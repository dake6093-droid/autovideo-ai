-- ============================================================
-- Migration 8: 添加 submitting 状态
-- ============================================================

ALTER TABLE public.video_tasks DROP CONSTRAINT IF EXISTS video_tasks_status_check;
ALTER TABLE public.video_tasks ADD CONSTRAINT video_tasks_status_check
    CHECK (status IN ('pending', 'submitting', 'queued', 'running', 'succeeded', 'failed', 'canceled'));

-- ============================================================
-- Migration 9: 添加财务跟踪字段
-- ============================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'video_tasks' AND column_name = 'reserved_at'
    ) THEN
        ALTER TABLE public.video_tasks ADD COLUMN reserved_at TIMESTAMPTZ;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'video_tasks' AND column_name = 'charged_at'
    ) THEN
        ALTER TABLE public.video_tasks ADD COLUMN charged_at TIMESTAMPTZ;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'video_tasks' AND column_name = 'released_at'
    ) THEN
        ALTER TABLE public.video_tasks ADD COLUMN released_at TIMESTAMPTZ;
    END IF;
END $$;

-- ============================================================
-- Migration 12: 日志和计数器
-- ============================================================

CREATE TABLE IF NOT EXISTS public.completion_logs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    task_id UUID REFERENCES public.video_tasks(id) ON DELETE CASCADE NOT NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('completion', 'failure', 'timeout')),
    status_before TEXT NOT NULL,
    status_after TEXT NOT NULL,
    error_code TEXT,
    retry_count INT DEFAULT 0,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.video_task_logs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    task_id UUID REFERENCES public.video_tasks(id) ON DELETE CASCADE NOT NULL,
    event_type TEXT NOT NULL,
    old_status TEXT,
    new_status TEXT,
    message TEXT,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.global_counters (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    counter_name TEXT NOT NULL UNIQUE,
    counter_value BIGINT DEFAULT 0 NOT NULL,
    last_updated TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.system_logs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    event_type TEXT NOT NULL,
    user_id UUID,
    task_id UUID,
    yunwu_task_id TEXT,
    details JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 创建索引
CREATE INDEX IF NOT EXISTS idx_video_tasks_user_id ON public.video_tasks(user_id);
CREATE INDEX IF NOT EXISTS idx_video_tasks_status ON public.video_tasks(status);
CREATE INDEX IF NOT EXISTS idx_projects_user_id ON public.projects(user_id);
CREATE INDEX IF NOT EXISTS idx_project_shots_project_id ON public.project_shots(project_id);
CREATE INDEX IF NOT EXISTS idx_project_shots_user_id ON public.project_shots(user_id);
CREATE INDEX IF NOT EXISTS idx_project_shots_status ON public.project_shots(status);

-- ============================================================
-- Migration 14: 批量生成 RPC（简化版）
-- ============================================================

-- 视频成本计算函数
CREATE OR REPLACE FUNCTION public.calculate_video_cost(
    p_duration INT,
    p_aspect_ratio TEXT DEFAULT 'landscape',
    p_size TEXT DEFAULT 'large'
)
RETURNS TABLE(cost INT)
LANGUAGE plpgsql
AS $$
DECLARE
    v_cost_per_second INT;
BEGIN
    SELECT cost_per_second INTO v_cost_per_second
    FROM public.pricing_rules
    WHERE aspect_ratio = p_aspect_ratio
      AND size = p_size
      AND is_active = true
    LIMIT 1;

    IF NOT FOUND THEN
        v_cost_per_second := 20;
    END IF;

    RETURN QUERY SELECT p_duration * v_cost_per_second::INT;
END;
$$;

-- 批量创建分镜 RPC
CREATE OR REPLACE FUNCTION public.create_project_shots_batch(
    p_project_id UUID,
    p_shots TEXT
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_shots_data JSONB;
    v_shot JSONB;
    v_created_count INT := 0;
    v_project_user_id UUID;
BEGIN
    SELECT user_id INTO v_project_user_id
    FROM public.projects
    WHERE id = p_project_id;

    IF NOT FOUND THEN
        RETURN json_build_object('success', false, 'error', 'PROJECT_NOT_FOUND');
    END IF;

    v_shots_data := p_shots::JSONB;

    FOR v_shot IN SELECT * FROM jsonb_array_elements(v_shots_data)
    LOOP
        INSERT INTO public.project_shots (
            project_id,
            user_id,
            shot_index,
            character_id,
            prompt,
            duration,
            aspect_ratio,
            ref_image_path
        ) VALUES (
            p_project_id,
            v_project_user_id,
            (v_shot->>'shot_index')::INT,
            (v_shot->>'character_id')::UUID,
            v_shot->>'prompt',
            (v_shot->>'duration')::INT,
            v_shot->>'aspect_ratio',
            v_shot->>'ref_image_url'
        )
        ON CONFLICT (project_id, shot_index) DO NOTHING;

        IF FOUND THEN
            v_created_count := v_created_count + 1;
        END IF;
    END LOOP;

    RETURN json_build_object(
        'success', true,
        'created_count', v_created_count
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_project_shots_batch FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_project_shots_batch TO authenticated;

-- 批量生成 RPC（简化版）
CREATE OR REPLACE FUNCTION public.generate_project_shots_batch(
    p_project_id UUID,
    p_shot_ids UUID[],
    p_user_id UUID DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_project public.projects%ROWTYPE;
    v_running_count INT;
BEGIN
    SELECT * INTO v_project
    FROM public.projects
    WHERE id = p_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN json_build_object('success', false, 'error', 'PROJECT_NOT_FOUND');
    END IF;

    IF p_user_id IS NOT NULL AND v_project.user_id != p_user_id THEN
        RETURN json_build_object('success', false, 'error', 'PERMISSION_DENIED');
    END IF;

    SELECT COUNT(*) INTO v_running_count
    FROM public.project_shots
    WHERE project_id = p_project_id
      AND status = 'running';

    IF v_running_count >= 2 THEN
        RETURN json_build_object('success', false, 'error', 'MAX_CONCURRENCY', 'message', '已有 2 个分镜正在生成中');
    END IF;

    RETURN json_build_object('success', true, 'message', '批量生成功能已就绪（简化版）');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.generate_project_shots_batch FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_project_shots_batch TO authenticated;
