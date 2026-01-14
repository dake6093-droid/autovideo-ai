-- ============================================================
-- Migration 12: 日志计数器和审计追踪（P0-2 修正 5）
-- ============================================================

-- 1. 创建系统日志表（用于生成验收证据）
CREATE TABLE IF NOT EXISTS public.system_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type TEXT NOT NULL,
    task_id UUID,
    user_id UUID,
    yunwu_task_id TEXT,
    details JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 创建索引
CREATE INDEX IF NOT EXISTS system_logs_event_type_idx
ON public.system_logs (event_type);

CREATE INDEX IF NOT EXISTS system_logs_task_id_idx
ON public.system_logs (task_id)
WHERE task_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS system_logs_user_id_idx
ON public.system_logs (user_id)
WHERE user_id IS NOT NULL;

-- 添加注释
COMMENT ON TABLE public.system_logs IS '
系统日志表（P0-2 验收证据）

用于生成可验收的证据：
1. 云雾 API 调用计数（yunwu_create_called）
2. 积分操作计数（credits_reserved/captured/released）
3. 状态转换日志（status_transition）
4. 错误日志（error）

event_type 类型：
- yunwu_create_called: 云雾 API 调用
- yunwu_create_skipped: 云雾 API 跳过（幂等）
- credits_reserved: 积分预留
- credits_captured: 积分扣减
- credits_released: 积分释放
- status_transition: 状态转换
- error: 错误
';

-- 2. 创建全局计数器表（用于验证"一次且仅一次"）
CREATE TABLE IF NOT EXISTS public.global_counters (
    counter_name TEXT PRIMARY KEY,
    counter_value BIGINT DEFAULT 0,
    last_updated TIMESTAMPTZ DEFAULT NOW()
);

-- 插入初始计数器
INSERT INTO public.global_counters (counter_name, counter_value)
VALUES
    ('yunwu_create_total', 0),
    ('yunwu_create_success', 0),
    ('yunwu_create_failed', 0),
    ('yunwu_create_skipped_idempotent', 0),
    ('credits_reserved_total', 0),
    ('credits_captured_total', 0),
    ('credits_released_total', 0)
ON CONFLICT (counter_name) DO NOTHING;

-- 添加注释
COMMENT ON TABLE public.global_counters IS '
全局计数器表（P0-2 验收证据）

用于验证"云雾 API 只调用一次"：
- yunwu_create_total: 总调用次数
- yunwu_create_success: 成功次数
- yunwu_create_failed: 失败次数
- yunwu_create_skipped_idempotent: 幂等跳过次数（防抖证据）

验收查询：
SELECT * FROM global_counters WHERE counter_name LIKE 'yunwu_create%';
预期结果：skipped_idempotent > 0 说明防抖生效
';

-- 3. 创建 RPC: log_event
CREATE OR REPLACE FUNCTION public.log_event(
    p_event_type TEXT,
    p_task_id UUID DEFAULT NULL,
    p_user_id UUID DEFAULT NULL,
    p_yunwu_task_id TEXT DEFAULT NULL,
    p_details JSONB DEFAULT '{}'::jsonb
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    -- 插入日志
    INSERT INTO public.system_logs (
        event_type, task_id, user_id, yunwu_task_id, details
    ) VALUES (
        p_event_type, p_task_id, p_user_id, p_yunwu_task_id, p_details
    );

    -- 更新全局计数器（如果存在）
    UPDATE public.global_counters
    SET counter_value = counter_value + 1,
        last_updated = NOW()
    WHERE counter_name = p_event_type;

    RETURN json_build_object(
        'success', true,
        'event_type', p_event_type,
        'logged_at', NOW()
    );
END;
$$;

-- 授权
GRANT EXECUTE ON FUNCTION public.log_event TO authenticated, service_role;

-- 4. 创建 RPC: get_counter
CREATE OR REPLACE FUNCTION public.get_counter(p_counter_name TEXT)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_record global_counters%ROWTYPE;
BEGIN
    SELECT * INTO v_record
    FROM public.global_counters
    WHERE counter_name = p_counter_name;

    IF NOT FOUND THEN
        RETURN json_build_object(
            'success', false,
            'error', 'COUNTER_NOT_FOUND',
            'message', '计数器不存在'
        );
    END IF;

    RETURN json_build_object(
        'success', true,
        'counter_name', v_record.counter_name,
        'counter_value', v_record.counter_value,
        'last_updated', v_record.last_updated
    );
END;
$$;

-- 授权
GRANT EXECUTE ON FUNCTION public.get_counter TO authenticated, service_role;

-- 5. 创建视图：云雾 API 调用汇总（验收证据）
CREATE OR REPLACE VIEW public.yunwu_api_call_summary AS
SELECT
    g.counter_name,
    g.counter_value,
    g.last_updated,
    COUNT(l.id) AS log_count
FROM public.global_counters g
LEFT JOIN public.system_logs l
    ON l.event_type = g.counter_name
WHERE g.counter_name LIKE 'yunwu_create%'
GROUP BY g.counter_name, g.counter_value, g.last_updated
ORDER BY g.counter_name;

COMMENT ON VIEW public.yunwu_api_call_summary IS '
云雾 API 调用汇总视图（验收证据）

查询示例：
SELECT * FROM yunwu_api_call_summary;

预期结果（防抖生效）：
yunwu_create_total | 100
yunwu_create_success | 50
yunwu_create_skipped_idempotent | 50  ← 说明 50 次重复请求被拦截
';

-- 6. 创建视图：积分操作汇总（验收证据）
CREATE OR REPLACE VIEW public.credit_operation_summary AS
SELECT
    g.counter_name,
    g.counter_value,
    g.last_updated,
    COUNT(l.id) AS log_count
FROM public.global_counters g
LEFT JOIN public.system_logs l
    ON l.event_type = g.counter_name
WHERE g.counter_name LIKE 'credits_%'
GROUP BY g.counter_name, g.counter_value, g.last_updated
ORDER BY g.counter_name;

COMMENT ON VIEW public.credit_operation_summary IS '
积分操作汇总视图（验收证据）

查询示例：
SELECT * FROM credit_operation_summary;
';

-- 7. 启用 RLS（仅 service_role 可写入）
ALTER TABLE public.system_logs ENABLE ROW LEVEL SECURITY;

-- 所有人可读
CREATE POLICY "Allow read access"
ON public.system_logs FOR SELECT
TO authenticated, service_role
USING (true);

-- 仅 service_role 可写
CREATE POLICY "Allow service_role write"
ON public.system_logs FOR INSERT
TO service_role
WITH CHECK (true);

-- 全局计数器表仅 service_role 可访问
ALTER TABLE public.global_counters ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow service_role all access"
ON public.global_counters FOR ALL
TO service_role
USING (true)
WITH CHECK (true);
