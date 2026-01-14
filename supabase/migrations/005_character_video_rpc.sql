-- ============================================================
-- Migration 5: 角色和视频任务RPC（仅service_role）
-- ============================================================

-- 1. 创建角色（允许authenticated调用，创建初始记录）
-- ⚠️ 只写入用户输入字段，yunwu_* 字段默认为空（由服务端后续更新）
CREATE OR REPLACE FUNCTION public.create_character(
    p_source_type TEXT,
    p_source_video_url TEXT,
    p_timestamps JSONB DEFAULT '{"start": "0,5"}'::jsonb,
    p_from_task_id TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_current_user_id UUID := auth.uid();
    v_caller_role TEXT := auth.role();
    v_character_id UUID;
BEGIN
    -- 权限校验：只允许 authenticated 或 service_role
    IF v_current_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHORIZED'
        );
    END IF;

    -- ⚠️ 只写入用户输入字段，yunwu_* 字段默认为空
    INSERT INTO public.characters (
        user_id, source_type, source_video_url,
        timestamps, from_task_id
    ) VALUES (
        v_current_user_id, p_source_type, p_source_video_url,
        p_timestamps, p_from_task_id
    ) RETURNING id INTO v_character_id;

    RETURN jsonb_build_object(
        'success', true,
        'character_id', v_character_id
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth;

-- 2. 更新角色云雾数据（仅服务端）
-- ⚠️ P0-5修正：函数体内强制校验 + search_path + REVOKE/GRANT
CREATE OR REPLACE FUNCTION public.update_character_yunwu_data(
    p_character_id UUID,
    p_yunwu_task_id TEXT,
    p_yunwu_face_images JSONB DEFAULT '[]'::jsonb,
    p_status TEXT DEFAULT 'processing'
)
RETURNS JSONB AS $$
DECLARE
    v_caller_role TEXT := auth.role();
    v_current_user_id UUID := auth.uid();
BEGIN
    -- ⚠️ P0-5: 函数体内强制校验 service_role
    IF v_caller_role != 'service_role' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'FORBIDDEN',
            'message', '此操作仅限服务端调用'
        );
    END IF;

    UPDATE public.characters
    SET
        yunwu_task_id = p_yunwu_task_id,
        yunwu_face_images = p_yunwu_face_images,
        status = p_status,
        updated_at = NOW()
    WHERE id = p_character_id;

    RETURN jsonb_build_object(
        'success', true,
        'character_id', p_character_id
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth;

-- 3. 创建视频任务（仅服务端）
-- ⚠️ P0-7修正：添加函数体内运行时 role 校验 + search_path
CREATE OR REPLACE FUNCTION public.create_video_task(
    p_idempotency_key TEXT,
    p_prompt TEXT,
    p_character_id UUID DEFAULT NULL,
    p_ref_image_urls TEXT[] DEFAULT '{}',
    p_duration INT DEFAULT 10,
    p_orientation TEXT DEFAULT 'landscape',
    p_size TEXT DEFAULT 'large'
)
RETURNS JSONB AS $$
DECLARE
    v_caller_role TEXT := auth.role();
    v_current_user_id UUID := auth.uid();
    v_cost INT;
    v_task_id UUID;
BEGIN
    -- ⚠️ P0-7: 函数体内强制校验 service_role
    IF v_caller_role != 'service_role' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'FORBIDDEN',
            'message', '此操作仅限服务端调用'
        );
    END IF;

    -- 权限校验
    IF v_current_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHORIZED'
        );
    END IF;

    -- ⚠️ 服务端计算成本
    v_cost := public.calculate_video_cost(
        p_duration => p_duration,
        p_orientation => p_orientation,
        p_size => p_size
    );

    -- 插入任务（cost 由服务端计算）
    INSERT INTO public.video_tasks (
        user_id, idempotency_key, prompt,
        character_id, ref_image_urls,
        duration, orientation, size,
        cost_credits,  -- ⚠️ 服务端计算
        status, reserved_at
    ) VALUES (
        v_current_user_id, p_idempotency_key, p_prompt,
        p_character_id, p_ref_image_urls,
        p_duration, p_orientation, p_size,
        v_cost,
        'reserved', NOW()
    ) RETURNING id INTO v_task_id;

    RETURN jsonb_build_object(
        'success', true,
        'task_id', v_task_id,
        'cost_credits', v_cost  -- 返回计算的成本
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth;

-- 4. 更新视频任务状态（仅服务端）
-- ⚠️ P0-5修正：函数体内强制校验 + search_path + REVOKE/GRANT
CREATE OR REPLACE FUNCTION public.update_video_task_status(
    p_task_id UUID,
    p_status TEXT,
    p_yunwu_task_id TEXT DEFAULT NULL,
    p_yunwu_video_url TEXT DEFAULT NULL,
    p_yunwu_cover_url TEXT DEFAULT NULL,
    p_yunwu_status JSONB DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_caller_role TEXT := auth.role();
    v_task RECORD;
BEGIN
    -- ⚠️ P0-5: 函数体内强制校验 service_role
    IF v_caller_role != 'service_role' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'FORBIDDEN',
            'message', '此操作仅限服务端调用'
        );
    END IF;

    UPDATE public.video_tasks
    SET
        status = p_status,
        yunwu_task_id = COALESCE(p_yunwu_task_id, yunwu_task_id),
        yunwu_video_url = COALESCE(p_yunwu_video_url, yunwu_video_url),
        yunwu_cover_url = COALESCE(p_yunwu_cover_url, yunwu_cover_url),
        yunwu_status = COALESCE(p_yunwu_status, yunwu_status),
        updated_at = NOW()
    WHERE id = p_task_id
    RETURNING * INTO v_task;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'TASK_NOT_FOUND'
        );
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'task_id', v_task.id,
        'status', v_task.status
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth;

-- ============================================================
-- Migration 5A: 服务端RPC授权
-- ============================================================

-- ⚠️ P0-5修正：添加 REVOKE/GRANT 确保权限强制执行

-- create_character: 允许 authenticated（用户创建初始记录）
REVOKE EXECUTE ON FUNCTION public.create_character FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_character TO authenticated;

-- update_character_yunwu_data: 仅 service_role
REVOKE EXECUTE ON FUNCTION public.update_character_yunwu_data FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_character_yunwu_data TO service_role;

-- create_video_task: 仅 service_role（防止伪造成本）
REVOKE EXECUTE ON FUNCTION public.create_video_task FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_video_task TO service_role;

-- update_video_task_status: 仅 service_role（防止伪造状态）
REVOKE EXECUTE ON FUNCTION public.update_video_task_status FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_video_task_status TO service_role;

-- ============================================================
-- Migration 5 完成
-- ============================================================
