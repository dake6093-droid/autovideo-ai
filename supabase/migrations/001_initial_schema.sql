-- ============================================================
-- Migration 1: 核心表结构（用户、积分、角色、视频）
-- ============================================================

-- 1. 积分账户表
CREATE TABLE public.credit_accounts (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL UNIQUE,
    balance INT DEFAULT 0 NOT NULL,           -- 总余额（包含冻结）
    reserved INT DEFAULT 0 NOT NULL,          -- 冻结金额
    total_earned INT DEFAULT 0 NOT NULL,      -- 累计充值
    total_consumed INT DEFAULT 0 NOT NULL,    -- 累计消费
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. 积分交易流水表
CREATE TABLE public.credit_transactions (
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

-- 复合唯一索引（幂等性保障）
CREATE UNIQUE INDEX idx_credit_transactions_idempotency
    ON public.credit_transactions (user_id, idempotency_key);

-- 3. 角色表
CREATE TABLE public.characters (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('video', 'task')),
    source_video_url TEXT,                    -- 用户输入
    from_task_id TEXT,                        -- 用户输入

    timestamps JSONB DEFAULT '{"start": "0,5"}'::jsonb,  -- 用户输入

    yunwu_task_id TEXT,                       -- 服务端写入
    yunwu_face_images JSONB DEFAULT '[]'::jsonb,  -- 服务端写入
    status TEXT DEFAULT 'processing' CHECK (status IN ('processing', 'completed', 'failed')),

    selected_face_image_url TEXT,
    used_in_video_tasks JSONB DEFAULT '[]'::jsonb,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_characters_user_id ON public.characters (user_id);
CREATE INDEX idx_characters_status ON public.characters (status);

-- 4. 视频任务表
CREATE TABLE public.video_tasks (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,
    idempotency_key TEXT NOT NULL,

    -- 用户输入
    prompt TEXT NOT NULL,
    character_id UUID REFERENCES public.characters(id) ON DELETE SET NULL,
    ref_image_urls TEXT[] DEFAULT '{}',
    duration INT DEFAULT 10,
    orientation TEXT CHECK (orientation IN ('landscape', 'portrait')),
    size TEXT CHECK (size IN ('large', 'small')),

    -- 服务端写入（云雾返回）
    yunwu_task_id TEXT,
    yunwu_video_url TEXT,
    yunwu_cover_url TEXT,
    yunwu_status JSONB,

    status TEXT DEFAULT 'pending' CHECK (status IN (
        'pending', 'reserved', 'processing', 'completed', 'failed', 'captured'
    )),

    cost_credits INT NOT NULL DEFAULT 0,      -- 服务端计算并写入
    reserved_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    captured_at TIMESTAMPTZ,

    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_video_tasks_user_id ON public.video_tasks (user_id);
CREATE INDEX idx_video_tasks_status ON public.video_tasks (status);
CREATE INDEX idx_video_tasks_yunwu_id ON public.video_tasks (yunwu_task_id);

CREATE UNIQUE INDEX idx_video_tasks_idempotency
    ON public.video_tasks (user_id, idempotency_key);

-- 5. 定价常量表
CREATE TABLE public.pricing_rules (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    rule_name TEXT NOT NULL UNIQUE,
    base_cost_per_second INT NOT NULL DEFAULT 5,
    orientation_multiplier JSONB DEFAULT '{"landscape": 1.5, "portrait": 1}'::jsonb,
    size_multiplier JSONB DEFAULT '{"large": 2, "small": 1}'::jsonb,
    is_active BOOLEAN DEFAULT true,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO public.pricing_rules (rule_name, base_cost_per_second, orientation_multiplier, size_multiplier)
VALUES (
    'default_video_pricing',
    5,
    '{"landscape": 1.5, "portrait": 1}'::jsonb,
    '{"large": 2, "small": 1}'::jsonb
);

-- 6. 更新时间触发器
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_credit_accounts_updated_at
    BEFORE UPDATE ON public.credit_accounts
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_characters_updated_at
    BEFORE UPDATE ON public.characters
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_video_tasks_updated_at
    BEFORE UPDATE ON public.video_tasks
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_pricing_rules_updated_at
    BEFORE UPDATE ON public.pricing_rules
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- Migration 1 完成
-- ============================================================
