-- ============================================================
-- Migration 7: Projects 表 RLS 策略
-- ============================================================

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_shots ENABLE ROW LEVEL SECURITY;

-- 1. projects RLS
CREATE POLICY "Users can view own projects"
    ON public.projects FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can create own projects"
    ON public.projects FOR INSERT
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own projects"
    ON public.projects FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own projects"
    ON public.projects FOR DELETE
    USING (auth.uid() = user_id);

-- 2. project_shots RLS
CREATE POLICY "Users can view own project shots"
    ON public.project_shots FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can create own project shots"
    ON public.project_shots FOR INSERT
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own project shots"
    ON public.project_shots FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own project shots"
    ON public.project_shots FOR DELETE
    USING (auth.uid() = user_id);

-- ============================================================
-- Migration 7 完成
-- ============================================================
