-- ============================================================
-- AutoVideo AI 数据库初始化脚本
-- ============================================================
-- 版本：v1.0（包含 Migration 001-014）
-- 执行方式：在 Supabase Dashboard → SQL Editor 中执行
-- ============================================================

-- ============================================================
-- Migration 1: 核心表结构
-- ============================================================

-- 1. 积分账户表
CREATE TABLE IF NOT EXISTS public.credit_accounts (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL UNIQUE,
    balance INT DEFAULT 0 NOT NULL,
    reserved INT DEFAULT 0 NOT NULL,
    total_earned INT DEFAULT 0 NOT NULL,
    total_consumed INT DEFAULT 0 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. 积分交易流水表
CREATE TABLE IF NOT EXISTS public.credit_transactions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,
    idempotency_key TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('reserve', 'capture', 'release', 'topup')),
    amount INT NOT NULL CHECK (amount > 0),
    balance_after INT NOT NULL,
    reserved_after INT NOT NULL,
    reference_type TEXT,
    reference_id TEXT,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed')),
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_transactions_idempotency
    ON public.credit_transactions (user_id, idempotency_key);

-- 3. 角色表
CREATE TABLE IF NOT EXISTS public.characters (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('video', 'task')),
    source_video_url TEXT,
    from_task_id TEXT,
    timestamps JSONB DEFAULT '{"start": "0,5"}'::jsonb,
    yunwu_task_id TEXT,
    yunwu_face_images JSONB DEFAULT '[]'::jsonb,
    status TEXT DEFAULT 'processing' CHECK (status IN ('processing', 'completed', 'failed')),
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. 视频任务表
CREATE TABLE IF NOT EXISTS public.video_tasks (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE,
    prompt TEXT NOT NULL,
    character_id UUID REFERENCES public.characters(id) ON DELETE SET NULL,
    ref_image_urls TEXT[] DEFAULT '{}',
    duration INT NOT NULL CHECK (duration > 0 AND duration <= 60),
    aspect_ratio TEXT NOT NULL CHECK (aspect_ratio IN ('landscape', 'portrait', 'square')),
    size TEXT DEFAULT 'large' CHECK (size IN ('small', 'large')),
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'submitting', 'queued', 'running', 'succeeded', 'failed', 'canceled')),
    result_video_url TEXT,
    yunwu_task_id TEXT UNIQUE,
    error_message TEXT,
    cost_credits INT DEFAULT 0,
    reserved_at TIMESTAMPTZ,
    charged_at TIMESTAMPTZ,
    released_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. 定价规则表
CREATE TABLE IF NOT EXISTS public.pricing_rules (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    size TEXT NOT NULL CHECK (size IN ('small', 'large')),
    aspect_ratio TEXT NOT NULL CHECK (aspect_ratio IN ('landscape', 'portrait', 'square')),
    cost_per_second INT NOT NULL CHECK (cost_per_second > 0),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(size, aspect_ratio)
);

-- 6. 项目表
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

-- 7. 项目分镜表
CREATE TABLE IF NOT EXISTS public.project_shots (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
    shot_index INT NOT NULL,
    character_id UUID REFERENCES public.characters(id) ON DELETE SET NULL,
    character_name TEXT,
    prompt TEXT NOT NULL,
    duration INT NOT NULL CHECK (duration > 0 AND duration <= 60),
    aspect_ratio TEXT NOT NULL CHECK (aspect_ratio IN ('landscape', 'portrait', 'square')),
    ref_image_path TEXT,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'queued', 'running', 'succeeded', 'failed', 'canceled')),
    last_task_id UUID REFERENCES public.video_tasks(id) ON DELETE SET NULL,
    result_video_url TEXT,
    error_message TEXT,
    cost_credits INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(project_id, shot_index)
);

-- 8. 用户积分汇总表（简化版）
CREATE TABLE IF NOT EXISTS public.user_credits (
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL PRIMARY KEY,
    balance INT DEFAULT 100 NOT NULL,
    total_earned INT DEFAULT 100 NOT NULL,
    total_consumed INT DEFAULT 0 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. 完成日志表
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

-- 10. 视频任务日志表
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

-- ============================================================
-- Migration 2: RLS 策略
-- ============================================================

ALTER TABLE public.credit_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_shots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_credits ENABLE ROW LEVEL SECURITY;

-- 1. credit_accounts RLS
DROP POLICY IF EXISTS "Users can view own credit account" ON public.credit_accounts;
CREATE POLICY "Users can view own credit account"
    ON public.credit_accounts FOR SELECT
    USING (auth.uid() = user_id);

-- 2. credit_transactions RLS
DROP POLICY IF EXISTS "Users can view own transactions" ON public.credit_transactions;
CREATE POLICY "Users can view own transactions"
    ON public.credit_transactions FOR SELECT
    USING (auth.uid() = user_id);

-- 3. characters RLS
DROP POLICY IF EXISTS "Users can view own characters" ON public.characters;
CREATE POLICY "Users can view own characters"
    ON public.characters FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own characters" ON public.characters;
CREATE POLICY "Users can delete own characters"
    ON public.characters FOR DELETE
    USING (auth.uid() = user_id);

-- 4. video_tasks RLS
DROP POLICY IF EXISTS "Users can view own video tasks" ON public.video_tasks;
CREATE POLICY "Users can view own video tasks"
    ON public.video_tasks FOR SELECT
    USING (auth.uid() = user_id);

-- 5. pricing_rules RLS
DROP POLICY IF EXISTS "All users can view pricing rules" ON public.pricing_rules;
CREATE POLICY "All users can view pricing rules"
    ON public.pricing_rules FOR SELECT
    USING (is_active = true);

-- 6. projects RLS
DROP POLICY IF EXISTS "Users can view own projects" ON public.projects;
CREATE POLICY "Users can view own projects"
    ON public.projects FOR SELECT
    USING (auth.uid() = user_id);

-- 7. project_shots RLS (严格限制，仅允许输入字段更新)
DROP POLICY IF EXISTS "Users can view own project shots" ON public.project_shots;
CREATE POLICY "Users can view own project shots"
    ON public.project_shots FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own project shots input fields" ON public.project_shots;
CREATE POLICY "Users can update own project shots input fields"
    ON public.project_shots FOR UPDATE
    WITH CHECK (
        auth.uid() = user_id
        AND OLD.status = 'pending'
        AND (NEW.status = 'pending' OR NEW.status = 'queued')
        AND COALESCE(NEW.result_video_url, OLD.result_video_url) = OLD.result_video_url
        AND COALESCE(NEW.error_message, OLD.error_message) = OLD.error_message
        AND COALESCE(NEW.last_task_id, OLD.last_task_id) = OLD.last_task_id
        AND COALESCE(NEW.cost_credits, OLD.cost_credits) = OLD.cost_credits
    );

-- 8. user_credits RLS
DROP POLICY IF EXISTS "Users can view own credits" ON public.user_credits;
CREATE POLICY "Users can view own credits"
    ON public.user_credits FOR SELECT
    USING (auth.uid() = user_id);

-- ============================================================
-- 用户注册触发器（自动创建积分账户）
-- ============================================================

DROP FUNCTION IF EXISTS public.handle_new_user() CASCADE;
CREATE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.user_credits (user_id, balance, total_earned)
    VALUES (NEW.id, 100, 100);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_create_init_credits ON auth.users;
CREATE TRIGGER on_auth_user_create_init_credits
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- 初始化定价规则
-- ============================================================

INSERT INTO public.pricing_rules (size, aspect_ratio, cost_per_second)
VALUES
    ('large', 'landscape', 20),
    ('large', 'portrait', 25),
    ('large', 'square', 15),
    ('small', 'landscape', 10),
    ('small', 'portrait', 12),
    ('small', 'square', 8)
ON CONFLICT (size, aspect_ratio) DO NOTHING;

-- ============================================================
-- 核心视频成本计算函数
-- ============================================================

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
        v_cost_per_second := 20; -- 默认价格
    END IF;

    RETURN QUERY SELECT p_duration * v_cost_per_second::INT;
END;
$$;

-- ============================================================
-- 完成初始化
-- ============================================================

-- 创建索引以提高查询性能
CREATE INDEX IF NOT EXISTS idx_video_tasks_user_id ON public.video_tasks(user_id);
CREATE INDEX IF NOT EXISTS idx_video_tasks_status ON public.video_tasks(status);
CREATE INDEX IF NOT EXISTS idx_video_tasks_idempotency ON public.video_tasks(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_projects_user_id ON public.projects(user_id);
CREATE INDEX IF NOT EXISTS idx_project_shots_project_id ON public.project_shots(project_id);
CREATE INDEX IF NOT EXISTS idx_project_shots_status ON public.project_shots(status);

COMMENT ON TABLE public.user_credits IS '用户积分汇总表（简化版，用于快速查询余额）';
COMMENT ON TABLE public.video_tasks IS '视频任务表';
COMMENT ON TABLE public.characters IS '角色表';
COMMENT ON TABLE public.projects IS '项目表';
COMMENT ON TABLE public.project_shots IS '项目分镜表';
COMMENT ON TABLE public.pricing_rules IS '定价规则表';

-- 初始化完成标记
DO $$
BEGIN
    RAISE NOTICE '==================================================';
    RAISE NOTICE 'AutoVideo AI 数据库初始化完成！';
    RAISE NOTICE '==================================================';
    RAISE NOTICE '✅ 已创建 10 个核心表';
    RAISE NOTICE '✅ 已启用 RLS 策略';
    RAISE NOTICE '✅ 已初始化定价规则（6 条）';
    RAISE NOTICE '✅ 已创建用户注册触发器（新用户赠送 100 积分）';
    RAISE NOTICE '==================================================';
    RAISE NOTICE '下一步：运行 npm run verify-env 验证环境';
    RAISE NOTICE '==================================================';
END $$;
