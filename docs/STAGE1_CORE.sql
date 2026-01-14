-- ============================================================
-- Migration 1: 核心表结构
-- ============================================================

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

INSERT INTO public.pricing_rules (size, aspect_ratio, cost_per_second)
VALUES
    ('large', 'landscape', 20),
    ('large', 'portrait', 25),
    ('large', 'square', 15),
    ('small', 'landscape', 10),
    ('small', 'portrait', 12),
    ('small', 'square', 8)
ON CONFLICT (size, aspect_ratio) DO NOTHING;

ALTER TABLE public.credit_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own credit account" ON public.credit_accounts;
CREATE POLICY "Users can view own credit account"
    ON public.credit_accounts FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own transactions" ON public.credit_transactions;
CREATE POLICY "Users can view own transactions"
    ON public.credit_transactions FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own characters" ON public.characters;
CREATE POLICY "Users can view own characters"
    ON public.characters FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own characters" ON public.characters;
CREATE POLICY "Users can delete own characters"
    ON public.characters FOR DELETE
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own video tasks" ON public.video_tasks;
CREATE POLICY "Users can view own video tasks"
    ON public.video_tasks FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "All users can view pricing rules" ON public.pricing_rules;
CREATE POLICY "All users can view pricing rules"
    ON public.pricing_rules FOR SELECT
    USING (is_active = true);

CREATE TABLE IF NOT EXISTS public.user_credits (
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL PRIMARY KEY,
    balance INT DEFAULT 100 NOT NULL,
    total_earned INT DEFAULT 100 NOT NULL,
    total_consumed INT DEFAULT 0 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.user_credits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own credits" ON public.user_credits;
CREATE POLICY "Users can view own credits"
    ON public.user_credits FOR SELECT
    USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.handle_new_user()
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
