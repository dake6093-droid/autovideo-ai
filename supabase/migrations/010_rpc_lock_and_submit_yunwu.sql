-- ============================================================
-- Migration 10: 数据库级别行锁 RPC（P0-2 修正 1）
-- ============================================================

-- 创建 RPC: lock_and_submit_yunwu
-- 用途：原子化地检查任务是否已提交云雾，未提交则锁定并返回"允许提交"信号
-- 安全措施：
--   1. FOR UPDATE 行级锁（数据库级别，不依赖 Supabase JS）
--   2. 检查 submit_started_at 防止并发提交
--   3. 限制 submit_attempts <= 3
--   4. 检查 yunwu_task_id 幂等性
CREATE OR REPLACE FUNCTION public.lock_and_submit_yunwu(
    p_task_id UUID,
    p_user_id UUID
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_task video_tasks%ROWTYPE;
    v_now TIMESTAMPTZ := NOW();
BEGIN
    -- ============================================================
    -- 步骤 1: 行锁查询任务（FOR UPDATE）
    -- ============================================================
    SELECT * INTO v_task
    FROM public.video_tasks
    WHERE id = p_task_id
      AND user_id = p_user_id
    FOR UPDATE;  -- 🔒 行级锁，防止并发

    -- 任务不存在
    IF NOT FOUND THEN
        RETURN json_build_object(
            'success', false,
            'error', 'TASK_NOT_FOUND',
            'message', '任务不存在'
        );
    END IF;

    -- ============================================================
    -- 步骤 2: 幂等性检查 - 已有 yunwu_task_id，直接返回（防抖）
    -- ============================================================
    IF v_task.yunwu_task_id IS NOT NULL THEN
        RETURN json_build_object(
            'success', true,
            'already_submitted', true,
            'data', json_build_object(
                'task_id', v_task.id,
                'yunwu_task_id', v_task.yunwu_task_id,
                'status', v_task.status,
                'submit_attempts', v_task.submit_attempts,
                'message', '任务已提交，正在处理中...'
            )
        );
    END IF;

    -- ============================================================
    -- 步骤 3: 检查提交次数限制（最多 3 次）
    -- ============================================================
    IF v_task.submit_attempts >= 3 THEN
        RETURN json_build_object(
            'success', false,
            'error', 'MAX_SUBMIT_ATTEMPTS',
            'message', '提交次数已达上限',
            'submit_attempts', v_task.submit_attempts
        );
    END IF;

    -- ============================================================
    -- 步骤 4: 防止并发重复提交（submit_started_at 检查）
    -- ============================================================
    IF v_task.submit_started_at IS NOT NULL THEN
        -- 检查是否超时（5 分钟内算作"正在提交"）
        IF v_now - v_task.submit_started_at < INTERVAL '5 minutes' THEN
            RETURN json_build_object(
                'success', false,
                'error', 'SUBMIT_IN_PROGRESS',
                'message', '任务正在提交中，请稍后...',
                'submit_started_at', v_task.submit_started_at
            );
        ELSE
            -- 超时，允许重试（计数器 +1）
            UPDATE public.video_tasks
            SET submit_attempts = submit_attempts + 1,
                submit_started_at = v_now
            WHERE id = p_task_id;

            RETURN json_build_object(
                'success', true,
                'allow_submit', true,
                'data', json_build_object(
                    'task_id', v_task.id,
                    'submit_attempts', v_task.submit_attempts + 1,
                    'message', '上次提交超时，允许重试'
                )
            );
        END IF;
    END IF;

    -- ============================================================
    -- 步骤 5: 首次提交 - 标记"正在提交"状态
    -- ============================================================
    UPDATE public.video_tasks
    SET status = 'queued',
        submit_started_at = v_now,
        submit_attempts = submit_attempts + 1,
        updated_at = v_now
    WHERE id = p_task_id;

    -- ============================================================
    -- 步骤 6: 返回"允许提交"信号
    -- ============================================================
    RETURN json_build_object(
        'success', true,
        'allow_submit', true,
        'data', json_build_object(
            'task_id', v_task.id,
            'submit_attempts', COALESCE(v_task.submit_attempts, 0) + 1,
            'submit_started_at', v_now,
            'message', '允许提交云雾 API'
        )
    );
END;
$$;

-- 授权 authenticated 用户调用
GRANT EXECUTE ON FUNCTION public.lock_and_submit_yunwu TO authenticated;

-- 添加注释
COMMENT ON FUNCTION public.lock_and_submit_yunwu IS '
数据库级别行锁 + 云雾提交许可检查（P0-2 修正核心）

验收标准：并发两个 POST 同一 idempotency_key，必须只有一个能拿到 allow_submit=true，
另一个直接返回 already_submitted=true

安全措施：
1. FOR UPDATE 行锁（数据库级别）
2. 检查 yunwu_task_id 幂等性
3. submit_started_at 防并发标记
4. submit_attempts 限制（最多 3 次）
5. 5 分钟超时自动重试

返回值：
- success + allow_submit: 允许调用云雾 API
- success + already_submitted: 已提交，返回已有任务
- success = false: 各种错误情况
';
