-- ============================================================
-- Migration 6: 项目表结构
-- ============================================================

CREATE TABLE IF NOT EXISTS public.projects (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'completed', 'archived')),
    total_shots INT DEFAULT 0 NOT NULL,
    completed_shots INT DEFAULT 0 NOT NULL,
    failed_shots INT DEFAULT 0 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.project_shots (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,
    shot_index INT NOT NULL,
    character_id UUID REFERENCES public.characters(id) ON DELETE SET NULL,
    character_name TEXT,
    prompt TEXT NOT NULL,
    duration INT NOT NULL CHECK (duration > 0 AND duration <= 60),
    aspect_ratio TEXT NOT NULL CHECK (aspect_ratio IN ('landscape', 'portrait', 'square')),
    ref_image_path TEXT,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'queued', 'running', 'succeeded', 'failed', 'canceled')),
    last_task_id UUID,
    result_video_url TEXT,
    error_message TEXT,
    cost_credits INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(project_id, shot_index)
);

CREATE INDEX IF NOT EXISTS idx_projects_user_id ON public.projects(user_id);
CREATE INDEX IF NOT EXISTS idx_project_shots_project_id ON public.project_shots(project_id);
CREATE INDEX IF NOT EXISTS idx_project_shots_user_id ON public.project_shots(user_id);
CREATE INDEX IF NOT EXISTS idx_project_shots_status ON public.project_shots(status);

-- ============================================================
-- Migration 7: 项目 RLS
-- ============================================================

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_shots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own projects" ON public.projects;
CREATE POLICY "Users can view own projects"
    ON public.projects FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own project shots" ON public.project_shots;
CREATE POLICY "Users can view own project shots"
    ON public.project_shots FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own project shots input fields" ON public.project_shots;
CREATE POLICY "Users can update own project shots input fields"
    ON public.project_shots FOR UPDATE
    USING (auth.uid() = user_id AND status = 'pending')
    WITH CHECK (auth.uid() = user_id);
