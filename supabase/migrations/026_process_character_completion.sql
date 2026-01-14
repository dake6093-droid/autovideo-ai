-- ============================================================
-- Migration 026: 角色完成处理 RPC - 扣费/退费逻辑
-- ============================================================
--
-- 角色创建完成后的积分处理：
-- - 成功：扣费（capture_credits）
-- - 失败：退费（release_credits）
-- - 与视频任务逻辑一致，确保积分安全
--
-- ============================================================

CREATE OR REPLACE FUNCTION public.process_character_completion(
    p_character_id UUID,
    p_yunwu_status TEXT,       -- 'completed' | 'failed'
    p_yunwu_task_id TEXT DEFAULT NULL,
    p_face_images JSONB DEFAULT NULL,
    p_username TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_character characters%ROWTYPE;
    v_now TIMESTAMPTZ := NOW();
    v_idempotency_key TEXT;
    v_cost_credits INT := 60;  -- 固定 60 积分
    v_capture_result JSONB;
    v_release_result JSONB;
BEGIN
    -- ============================================================
    -- 步骤 1: 行锁查询角色（FOR UPDATE）
    -- ============================================================
    SELECT * INTO v_character
    FROM public.characters
    WHERE id = p_character_id
    FOR UPDATE;  -- 🔒 行级锁

    -- 角色不存在
    IF NOT FOUND THEN
        RETURN json_build_object(
            'success', false,
            'error', 'CHARACTER_NOT_FOUND',
            'message', '角色不存在'
        );
    END IF;

    v_idempotency_key := v_character.idempotency_key;

    -- ============================================================
    -- 步骤 2: 幂等性检查 - 已是财务终态，直接返回
    -- ============================================================
    -- 检查 charged_at（已扣费）
    IF v_character.charged_at IS NOT NULL THEN
        RETURN json_build_object(
            'success', true,
            'already_processed', true,
            'data', json_build_object(
                'character_id', v_character.id,
                'status', v_character.status,
                'charged_at', v_character.charged_at,
                'released_at', v_character.released_at,
                'message', '角色已扣费，跳过处理'
            )
        );
    END IF;

    -- 检查 released_at（已释放）
    IF v_character.released_at IS NOT NULL THEN
        RETURN json_build_object(
            'success', true,
            'already_processed', true,
            'data', json_build_object(
                'character_id', v_character.id,
                'status', v_character.status,
                'charged_at', v_character.charged_at,
                'released_at', v_character.released_at,
                'message', '角色已释放，跳过处理'
            )
        );
    END IF;

    -- ============================================================
    -- 步骤 3: 云雾任务完成 - 首次进入终态
    -- ============================================================
    IF p_yunwu_status = 'completed' AND p_face_images IS NOT NULL THEN
        -- 3.1 更新角色状态（保存云雾数据）
        UPDATE public.characters
        SET status = 'completed',
            yunwu_task_id = p_yunwu_task_id,
            yunwu_face_images = p_face_images,
            username = COALESCE(p_username, username),
            selected_face_image_url = CASE
                WHEN jsonb_array_length(p_face_images) > 0
                THEN p_face_images->>0
                ELSE NULL
            END,
            updated_at = v_now
        WHERE id = p_character_id;

        -- 3.2 扣减积分（调用 capture_credits RPC）
        SELECT * INTO v_capture_result
        FROM public.capture_credits(
            v_idempotency_key,
            v_cost_credits,
            'character',
            v_character.id::TEXT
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
        UPDATE public.characters
        SET charged_at = v_now,
            released_at = NULL  -- 确保不冲突
        WHERE id = p_character_id;

        -- 3.4 返回成功
        RETURN json_build_object(
            'success', true,
            'data', json_build_object(
                'character_id', v_character.id,
                'status', 'completed',
                'charged_at', v_now,
                'message', '角色创建完成，积分已扣减'
            )
        );
    END IF;

    -- ============================================================
    -- 步骤 4: 云雾任务失败 - 首次进入终态
    -- ============================================================
    IF p_yunwu_status = 'failed' THEN
        -- 4.1 更新角色状态（失败）
        UPDATE public.characters
        SET status = 'failed',
            updated_at = v_now
        WHERE id = p_character_id;

        -- 4.2 释放积分（调用 release_credits RPC）
        SELECT * INTO v_release_result
        FROM public.release_credits(
            v_idempotency_key,
            v_cost_credits,
            'character',
            v_character.id::TEXT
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
        UPDATE public.characters
        SET released_at = v_now,
            charged_at = NULL  -- 确保不冲突
        WHERE id = p_character_id;

        -- 4.4 返回成功
        RETURN json_build_object(
            'success', true,
            'data', json_build_object(
                'character_id', v_character.id,
                'status', 'failed',
                'released_at', v_now,
                'message', '角色创建失败，积分已释放'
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

-- 授权 service_role 调用
GRANT EXECUTE ON FUNCTION public.process_character_completion TO service_role;

-- 添加注释
COMMENT ON FUNCTION public.process_character_completion IS '
角色完成处理 RPC - 扣费/退费逻辑

与视频任务逻辑一致：
1. FOR UPDATE 行锁确保并发安全
2. 检查 charged_at/released_at 财务终态
3. 成功：capture_credits 扣费
4. 失败：release_credits 退费
5. 幂等性：已是终态直接返回

验收标准：
1. 并发请求只能有一个执行 capture/release
2. 已是终态（charged_at/released_at NOT NULL），直接返回
3. 不依赖 status 字符串，使用独立财务字段
';

-- ============================================================
-- Migration 026 完成
-- ============================================================
