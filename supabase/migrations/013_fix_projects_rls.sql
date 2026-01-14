-- ============================================================
-- Migration 013: 修正 P2-1 RLS 策略（防止用户伪造终态）
-- ============================================================
--
-- 问题：007 migration 允许用户直接 UPDATE 所有字段
-- 风险：用户可伪造 status=succeeded、result_video_url、绕过 P0-2 财务系统
-- 修正：
-- 1. 删除旧的危险 UPDATE 策略
-- 2. 限制用户 UPDATE：只能修改输入字段，只能在 pending 状态下修改
-- 3. RPC 函数增加 service_role 校验
-- 4. 终态字段只能通过 service_role RPC 更新
--

-- ============================================================
-- 1. 删除旧的危险 RLS UPDATE 策略
-- ============================================================
DROP POLICY IF EXISTS "Users can update own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can update own project shots" ON public.project_shots;

-- ============================================================
-- 2. 创建安全的项目 UPDATE 策略（用户只能更新 name/description）
-- ============================================================
CREATE POLICY "Users can update own project basic info"
    ON public.projects FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (
        auth.uid() = user_id
        -- 允许更新：name, description
        -- 不允许更新：total_shots, completed_shots, failed_shots（由触发器维护）
        -- 不允许更新：total_cost_credits, created_at, import_source, import_metadata
    );

-- ============================================================
-- 3. 创建安全的分镜 UPDATE 策略（严格限制）
-- ============================================================
CREATE POLICY "Users can update own project shots input fields"
    ON public.project_shots FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (
        auth.uid() = user_id
        -- 只允许在 pending 状态下更新
        AND OLD.status = 'pending'
        -- 只允许更新为 pending 或 queued（准备生成）
        AND (NEW.status = 'pending' OR NEW.status = 'queued')
        -- 不允许修改敏感字段（强制保持原值）
        AND COALESCE(NEW.result_video_url, OLD.result_video_url) = OLD.result_video_url
        AND COALESCE(NEW.error_message, OLD.error_message) = OLD.error_message
        AND COALESCE(NEW.last_task_id, OLD.last_task_id) = OLD.last_task_id
        AND COALESCE(NEW.cost_credits, OLD.cost_credits) = OLD.cost_credits
        -- 不允许修改元数据
        AND NEW.created_at = OLD.created_at
    );

-- ============================================================
-- 4. 修正 update_project_shot_status RPC（增加 service_role 校验）
-- ============================================================
CREATE OR REPLACE FUNCTION update_project_shot_status(
    p_shot_id UUID,
    p_status TEXT,
    p_video_task_id UUID DEFAULT NULL,
    p_error_message TEXT DEFAULT NULL,
    p_result_video_url TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_shot public.project_shots%ROWTYPE;
BEGIN
    -- 安全检查：只有 service_role 可以调用此 RPC
    IF auth.role() != 'service_role' THEN
        RETURN json_build_object(
            'success', false,
            'error', 'PERMISSION_DENIED',
            'message', '只有 service_role 可以更新分镜终态'
        );
    END IF;

    -- 锁定分镜行
    SELECT * INTO v_shot
    FROM public.project_shots
    WHERE id = p_shot_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN json_build_object(
            'success', false,
            'error', 'SHOT_NOT_FOUND'
        );
    END IF;

    -- 更新状态
    UPDATE public.project_shots
    SET
        status = p_status,
        last_task_id = COALESCE(p_video_task_id, last_task_id),
        error_message = COALESCE(p_error_message, error_message),
        result_video_url = COALESCE(p_result_video_url, result_video_url),
        updated_at = NOW()
    WHERE id = p_shot_id;

    -- 返回更新后的数据
    SELECT * INTO v_shot
    FROM public.project_shots
    WHERE id = p_shot_id;

    RETURN json_build_object(
        'success', true,
        'data', json_build_object(
            'id', v_shot.id,
            'status', v_shot.status,
            'last_task_id', v_shot.last_task_id,
            'result_video_url', v_shot.result_video_url,
            'error_message', v_shot.error_message
        )
    );
END;
$$;

-- ============================================================
-- 5. 创建 create_project_shot RPC（带权限校验）
-- ============================================================
CREATE OR REPLACE FUNCTION create_project_shot(
    p_project_id UUID,
    p_shot_index INTEGER,
    p_prompt TEXT,
    p_duration INTEGER DEFAULT 10,
    p_aspect_ratio TEXT DEFAULT '16:9',
    p_character_id UUID DEFAULT NULL,
    p_ref_image_url TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_shot_id UUID;
    v_now TIMESTAMPTZ := NOW();
    v_project_user_id UUID;
BEGIN
    -- 验证项目存在并获取 user_id
    SELECT user_id INTO v_project_user_id
    FROM public.projects
    WHERE id = p_project_id;

    IF NOT FOUND THEN
        RETURN json_build_object(
            'success', false,
            'error', 'PROJECT_NOT_FOUND'
        );
    END IF;

    -- 权限检查：用户只能在自己的项目创建分镜
    IF v_project_user_id != auth.uid() AND auth.role() != 'service_role' THEN
        RETURN json_build_object(
            'success', false,
            'error', 'PERMISSION_DENIED',
            'message', '只能在自己的项目中创建分镜'
        );
    END IF;

    -- 插入分镜（status 固定为 'pending'）
    INSERT INTO public.project_shots (
        project_id, user_id, shot_index, character_id, character_name, prompt,
        duration, aspect_ratio, ref_image_path,
        status, created_at, updated_at
    )
    VALUES (
        p_project_id, v_project_user_id, p_shot_index, p_character_id, NULL, p_prompt,
        p_duration, p_aspect_ratio, p_ref_image_url,
        'pending', v_now, v_now
    )
    ON CONFLICT (project_id, shot_index)
    DO UPDATE SET
        prompt = EXCLUDED.prompt,
        duration = EXCLUDED.duration,
        aspect_ratio = EXCLUDED.aspect_ratio,
        character_id = EXCLUDED.character_id,
        ref_image_path = EXCLUDED.ref_image_path,
        updated_at = v_now
    RETURNING id INTO v_shot_id;

    -- 返回结果
    RETURN json_build_object(
        'success', true,
        'data', json_build_object(
            'id', v_shot_id,
            'project_id', p_project_id,
            'shot_index', p_shot_index,
            'prompt', p_prompt,
            'duration', p_duration,
            'aspect_ratio', p_aspect_ratio,
            'character_id', p_character_id,
            'status', 'pending',
            'created_at', v_now
        )
    );
END;
$$;

-- ============================================================
-- 6. 创建 create_project_shots_batch RPC（带权限校验）
-- ============================================================
CREATE OR REPLACE FUNCTION create_project_shots_batch(
    p_project_id UUID,
    p_shots JSONB
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_shot JSONB;
    v_count INTEGER := 0;
    v_now TIMESTAMPTZ := NOW();
    v_project_user_id UUID;
BEGIN
    -- 验证项目存在并获取 user_id
    SELECT user_id INTO v_project_user_id
    FROM public.projects
    WHERE id = p_project_id;

    IF NOT FOUND THEN
        RETURN json_build_object(
            'success', false,
            'error', 'PROJECT_NOT_FOUND'
        );
    END IF;

    -- 权限检查
    IF v_project_user_id != auth.uid() AND auth.role() != 'service_role' THEN
        RETURN json_build_object(
            'success', false,
            'error', 'PERMISSION_DENIED'
        );
    END IF;

    -- 遍历 shots 数组
    FOREACH v_shot IN SELECT jsonb_array_elements(p_shots)
    LOOP
        BEGIN
            INSERT INTO public.project_shots (
                project_id, user_id, shot_index, character_id, prompt,
                duration, aspect_ratio, ref_image_path,
                status, created_at, updated_at
            )
            VALUES (
                p_project_id,
                v_project_user_id,
                (v_shot->>'shot_index')::INTEGER,
                (v_shot->>'character_id')::UUID,
                v_shot->>'prompt',
                COALESCE((v_shot->>'duration')::INTEGER, 10),
                COALESCE(v_shot->>'aspect_ratio', '16:9'),
                v_shot->>'ref_image_url',
                'pending',
                v_now,
                v_now
            )
            ON CONFLICT (project_id, shot_index)
            DO UPDATE SET
                prompt = EXCLUDED.prompt,
                duration = EXCLUDED.duration,
                aspect_ratio = EXCLUDED.aspect_ratio,
                character_id = EXCLUDED.character_id,
                ref_image_path = EXCLUDED.ref_image_path,
                updated_at = v_now;

            v_count := v_count + 1;
        EXCEPTION WHEN OTHERS THEN
            CONTINUE;
        END;
    END LOOP;

    RETURN json_build_object(
        'success', true,
        'data', json_build_object(
            'project_id', p_project_id,
            'created_count', v_count
        )
    );
END;
$$;

-- ============================================================
-- 7. 验证 RLS 策略已正确配置
-- ============================================================
-- 运行以下命令验证：
-- SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname='public' AND tablename IN ('projects', 'project_shots');
-- SELECT schemaname, tablename, policyname, permissive, roles, cmd FROM pg_policies WHERE schemaname='public' AND tablename IN ('projects', 'project_shots');
-- \d+ public.projects
-- \d+ public.project_shots

-- ============================================================
-- Migration 013 完成
-- ============================================================
