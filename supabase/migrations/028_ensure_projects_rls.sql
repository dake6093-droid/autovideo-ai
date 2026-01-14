-- ============================================================
-- Migration 28: 确保 Projects 表 RLS 策略已应用
-- ============================================================

-- 启用 RLS
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_shots ENABLE ROW LEVEL SECURITY;

-- 删除已存在的策略（如果存在）
DROP POLICY IF EXISTS "Users can view own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can create own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can update own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can delete own projects" ON public.projects;

-- 重新创建 projects RLS 策略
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

-- 删除 project_shots 的已存在策略（如果存在）
DROP POLICY IF EXISTS "Users can view own project shots" ON public.project_shots;
DROP POLICY IF EXISTS "Users can create own project shots" ON public.project_shots;
DROP POLICY IF EXISTS "Users can update own project shots" ON public.project_shots;
DROP POLICY IF EXISTS "Users can delete own project shots" ON public.project_shots;

-- 重新创建 project_shots RLS 策略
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
-- Migration 28 完成
-- ============================================================
