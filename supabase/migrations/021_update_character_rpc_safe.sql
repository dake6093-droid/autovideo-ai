-- ============================================================
-- Migration 21: 更新角色 RPC - 自动设置选中头像（安全版本）
-- ============================================================

-- 更新 update_character_yunwu_data 函数
-- 当状态为 completed 时，自动从 yunwu_face_images 中选择第一张图片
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
    v_has_column BOOLEAN;
    v_selected_face_url TEXT;
BEGIN
    -- ⚠️ 函数体内强制校验 service_role
    IF v_caller_role != 'service_role' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'FORBIDDEN',
            'message', '此操作仅限服务端调用'
        );
    END IF;

    -- 检查 selected_face_image_url 字段是否存在
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'characters'
        AND column_name = 'selected_face_image_url'
    ) INTO v_has_column;

    -- 如果字段存在且状态为 completed 且 yunwu_face_images 不为空，自动选择第一张图片
    IF v_has_column AND p_status = 'completed' AND jsonb_array_length(p_yunwu_face_images) > 0 THEN
        v_selected_face_url := p_yunwu_face_images->>0;
    END IF;

    -- 根据字段是否存在构建不同的更新语句
    IF v_has_column THEN
        UPDATE public.characters
        SET
            yunwu_task_id = p_yunwu_task_id,
            yunwu_face_images = p_yunwu_face_images,
            status = p_status,
            selected_face_image_url = COALESCE(v_selected_face_url, selected_face_image_url),
            updated_at = NOW()
        WHERE id = p_character_id;
    ELSE
        UPDATE public.characters
        SET
            yunwu_task_id = p_yunwu_task_id,
            yunwu_face_images = p_yunwu_face_images,
            status = p_status,
            updated_at = NOW()
        WHERE id = p_character_id;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'character_id', p_character_id
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth;

-- 确保权限设置正确
REVOKE EXECUTE ON FUNCTION public.update_character_yunwu_data FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_character_yunwu_data TO service_role;

-- ============================================================
-- Migration 21 完成
-- ============================================================
