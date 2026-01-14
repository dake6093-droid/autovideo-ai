-- ============================================================
-- Migration 11: 原子化终态推进 RPC（P0-2 修正 3）
-- ============================================================

-- 创建 RPC: process_video_task_completion
-- 用途：原子化地处理任务完成状态 + 财务动作（capture/release）
-- 解决问题：webhook + poll 竞态条件
--
-- 关键点：
--   1. 整个"终态推进 + 财务动作"在单个 RPC 中完成
--   2. FOR UPDATE 行锁确保只有一个进程能处理
--   3. 检查 charged_at/released_at 而不是 status 字符串
--   4. 幂等性：已是终态直接返回，不重复操作
CREATE OR REPLACE FUNCTION public.process_video_task_completion(
    p_task_id UUID,
    p_yunwu_status TEXT,       -- 'completed' | 'failed'
    p_video_url TEXT DEFAULT NULL,
    p_cover_url TEXT DEFAULT NULL,
    p_yunwu_raw JSONB DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_task video_tasks%ROWTYPE;
    v_now TIMESTAMPTZ := NOW();
    v_idempotency_key TEXT;
    v_cost_credits INT;
    v_capture_result JSONB;
    v_release_result JSONB;
BEGIN
    -- ============================================================
    -- 步骤 1: 行锁查询任务（FOR UPDATE）
    -- ============================================================
    SELECT * INTO v_task
    FROM public.video_tasks
    WHERE id = p_task_id
    FOR UPDATE;  -- 🔒 行级锁

    -- 任务不存在
    IF NOT FOUND THEN
        RETURN json_build_object(
            'success', false,
            'error', 'TASK_NOT_FOUND',
            'message', '任务不存在'
        );
    END IF;

    v_idempotency_key := v_task.idempotency_key;
    v_cost_credits := v_task.cost_credits;

    -- ============================================================
    -- 步骤 2: 幂等性检查 - 已是财务终态，直接返回
    -- ============================================================
    -- 检查 charged_at（已扣费）
    IF v_task.charged_at IS NOT NULL THEN
        RETURN json_build_object(
            'success', true,
            'already_processed', true,
            'data', json_build_object(
                'task_id', v_task.id,
                'status', v_task.status,
                'charged_at', v_task.charged_at,
                'released_at', v_task.released_at,
                'message', '任务已扣费，跳过处理'
            )
        );
    END IF;

    -- 检查 released_at（已释放）
    IF v_task.released_at IS NOT NULL THEN
        RETURN json_build_object(
            'success', true,
            'already_processed', true,
            'data', json_build_object(
                'task_id', v_task.id,
                'status', v_task.status,
                'charged_at', v_task.charged_at,
                'released_at', v_task.released_at,
                'message', '任务已释放，跳过处理'
            )
        );
    END IF;

    -- ============================================================
    -- 步骤 3: 云雾任务完成 - 首次进入终态
    -- ============================================================
    IF p_yunwu_status = 'completed' AND p_video_url IS NOT NULL THEN
        -- 3.1 更新任务状态（保存视频信息）
        UPDATE public.video_tasks
        SET status = 'succeeded',
            yunwu_video_url = p_video_url,
            yunwu_cover_url = p_cover_url,
            yunwu_status = p_yunwu_raw,
            updated_at = v_now
        WHERE id = p_task_id;

        -- 3.2 扣减积分（调用 capture_credits RPC）
        SELECT * INTO v_capture_result
        FROM public.capture_credits(
            v_idempotency_key,
            v_cost_credits,
            'video_task',
            v_task.id::TEXT
        );

        -- 检查扣费是否成功
        IF (v_capture_result->>'success')::BOOLEAN = false THEN
            RETURN json_build_object(
                'success', false,
                'error', 'CAPTURE_FAILED',
                'message', '扣减积分失败',
                'capture_result', v_capture_result
            );
        END IF;

        -- 3.3 更新财务状态（charged_at）
        UPDATE public.video_tasks
        SET charged_at = v_now,
            released_at = NULL  -- 确保不冲突
        WHERE id = p_task_id;

        -- 3.4 返回成功
        RETURN json_build_object(
            'success', true,
            'data', json_build_object(
                'task_id', v_task.id,
                'status', 'succeeded',
                'charged_at', v_now,
                'video_url', p_video_url,
                'cover_url', p_cover_url,
                'message', '任务完成，积分已扣减'
            )
        );
    END IF;

    -- ============================================================
    -- 步骤 4: 云雾任务失败 - 首次进入终态
    -- ============================================================
    IF p_yunwu_status = 'failed' THEN
        -- 4.1 更新任务状态（保存失败信息）
        UPDATE public.video_tasks
        SET status = 'failed',
            yunwu_status = p_yunwu_raw,
            updated_at = v_now
        WHERE id = p_task_id;

        -- 4.2 释放积分（调用 release_credits RPC）
        SELECT * INTO v_release_result
        FROM public.release_credits(
            v_idempotency_key,
            v_cost_credits,
            'video_task',
            v_task.id::TEXT
        );

        -- 检查释放是否成功
        IF (v_release_result->>'success')::BOOLEAN = false THEN
            RETURN json_build_object(
                'success', false,
                'error', 'RELEASE_FAILED',
                'message', '释放积分失败',
                'release_result', v_release_result
            );
        END IF;

        -- 4.3 更新财务状态（released_at）
        UPDATE public.video_tasks
        SET released_at = v_now,
            charged_at = NULL  -- 确保不冲突
        WHERE id = p_task_id;

        -- 4.4 返回成功
        RETURN json_build_object(
            'success', true,
            'data', json_build_object(
                'task_id', v_task.id,
                'status', 'failed',
                'released_at', v_now,
                'message', '任务失败，积分已释放'
            )
        );
    END IF;

    -- ============================================================
    -- 步骤 5: 未知状态
    -- ============================================================
    RETURN json_build_object(
        'success', false,
        'error', 'INVALID_STATUS',
        'message', '无效的云雾状态：' || p_yunwu_status,
        'expected', 'completed | failed'
    );
END;
$$;

-- 授权 service_role 调用（webhook 使用）
GRANT EXECUTE ON FUNCTION public.process_video_task_completion TO service_role;

-- 添加注释
COMMENT ON FUNCTION public.process_video_task_completion IS '
原子化终态推进 RPC（P0-2 修正 3）

解决问题：webhook + poll 竞态条件
- 两个进程同时调用此 RPC
- FOR UPDATE 行锁确保只有一个能进入处理逻辑
- 另一个等待锁释放后，读取到 charged_at/released_at，直接返回

验收标准：
1. 并发 webhook + poll，只能有一个执行 capture/release
2. 已是终态（charged_at/released_at NOT NULL），直接返回
3. 不依赖 status 字符串，使用独立财务字段

安全措施：
1. FOR UPDATE 行锁（数据库级别）
2. 检查 charged_at/released_at（财务终态）
3. capture/release 在同一事务中
4. 更新财务字段（charged_at/released_at）
';
