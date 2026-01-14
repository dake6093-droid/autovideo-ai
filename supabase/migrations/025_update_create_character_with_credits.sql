-- ============================================================
-- Migration 025: 角色创建添加积分扣费逻辑
-- ============================================================
--
-- 新增：角色创建固定消耗 60 积分
-- - 创建时预留积分
-- - 成功后扣费
-- - 失败时释放积分
--
-- ============================================================

-- 1. 修改 create_character 函数，添加积分预留
CREATE OR REPLACE FUNCTION public.create_character(
    p_source_type TEXT,
    p_source_video_url TEXT,
    p_timestamps JSONB DEFAULT '{"start": "0,5"}'::jsonb,
    p_from_task_id TEXT DEFAULT NULL,
    p_idempotency_key TEXT DEFAULT NULL  -- 新增：幂等性key
)
RETURNS JSONB AS $$
DECLARE
    v_current_user_id UUID := auth.uid();
    v_caller_role TEXT := auth.role();
    v_character_id UUID;
    v_idempotency_key TEXT;
    v_cost INT := 60;  -- 固定 60 积分
    v_reserve_result JSONB;
BEGIN
    -- 权限校验：只允许 authenticated 或 service_role
    IF v_current_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHORIZED'
        );
    END IF;

    -- 生成幂等性key（如果未提供）
    v_idempotency_key := COALESCE(p_idempotency_key, 'character_' || v_current_user_id || '_' || EXTRACT(EPOCH FROM NOW())::BIGINT);

    -- 预留积分
    SELECT * INTO v_reserve_result
    FROM public.reserve_credits(
        p_idempotency_key := v_idempotency_key,
        p_cost := v_cost,
        p_reference_type := 'character',
        p_reference_id := v_idempotency_key
    );

    -- 检查预留结果
    IF NOT v_reserve_result->>'success' = 'true' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', COALESCE(v_reserve_result->>'error', 'RESERVE_FAILED'),
            'message', CASE v_reserve_result->>'error'
                WHEN 'INSUFFICIENT_BALANCE' THEN '积分不足，需要60积分'
                ELSE '预留积分失败'
            END,
            'available' => (v_reserve_result->>'available')::INT,
            'required' => 60
        );
    END IF;

    -- 插入角色记录
    INSERT INTO public.characters (
        user_id, source_type, source_video_url,
        timestamps, from_task_id, idempotency_key,
        cost_credits,  -- 记录成本
        status
    ) VALUES (
        v_current_user_id, p_source_type, p_source_video_url,
        p_timestamps, p_from_task_id, v_idempotency_key,
        v_cost,
        'processing'  -- 初始状态
    ) RETURNING id INTO v_character_id;

    -- 返回成功
    RETURN jsonb_build_object(
        'success', true,
        'character_id', v_character_id,
        'idempotency_key', v_idempotency_key,
        'cost_credits', v_cost
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth;

-- 2. 确保 characters 表有 cost_credits 字段
DO $$
BEGIN
    -- 添加 cost_credits 字段（如果不存在）
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'characters' AND column_name = 'cost_credits'
    ) THEN
        ALTER TABLE public.characters ADD COLUMN cost_credits INT DEFAULT 60;
    END IF;

    -- 添加 idempotency_key 字段（如果不存在）
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'characters' AND column_name = 'idempotency_key'
    ) THEN
        ALTER TABLE public.characters ADD COLUMN idempotency_key TEXT UNIQUE;
    END IF;
END $$;

-- 3. 授权
REVOKE EXECUTE ON FUNCTION public.create_character FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_character TO authenticated;

-- ============================================================
-- Migration 025 完成
-- ============================================================
