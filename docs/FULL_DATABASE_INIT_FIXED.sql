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
    type TEXT NOT NULL CHECK (type IN (''reserve'', ''capture'', ''release'', ''topup'')),
    amount INT NOT NULL CHECK (amount > 0),
    balance_after INT NOT NULL,
    reserved_after INT NOT NULL,
    reference_type TEXT,
    reference_id TEXT,
    status TEXT DEFAULT ''pending'' CHECK (status IN (''pending'', ''completed'', ''failed'')),
    metadata JSONB DEFAULT ''{}'',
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
    source_type TEXT NOT NULL CHECK (source_type IN (''video'', ''task'')),
    source_video_url TEXT,                    -- 用户输入
    from_task_id TEXT,                        -- 用户输入

    timestamps JSONB DEFAULT ''{"start": "0,5"}''::jsonb,  -- 用户输入

    yunwu_task_id TEXT,                       -- 服务端写入
    yunwu_face_images JSONB DEFAULT ''[]''::jsonb,  -- 服务端写入
    status TEXT DEFAULT ''processing'' CHECK (status IN (''processing'', ''completed'', ''failed'')),

    selected_face_image_url TEXT,
    used_in_video_tasks JSONB DEFAULT ''[]''::jsonb,
    metadata JSONB DEFAULT ''{}'',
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
    ref_image_urls TEXT[] DEFAULT ''{}'',
    duration INT DEFAULT 10,
    orientation TEXT CHECK (orientation IN (''landscape'', ''portrait'')),
    size TEXT CHECK (size IN (''large'', ''small'')),

    -- 服务端写入（云雾返回）
    yunwu_task_id TEXT,
    yunwu_video_url TEXT,
    yunwu_cover_url TEXT,
    yunwu_status JSONB,

    status TEXT DEFAULT ''pending'' CHECK (status IN (
        ''pending'', ''reserved'', ''processing'', ''completed'', ''failed'', ''captured''
    )),

    cost_credits INT NOT NULL DEFAULT 0,      -- 服务端计算并写入
    reserved_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    captured_at TIMESTAMPTZ,

    metadata JSONB DEFAULT ''{}'',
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
    orientation_multiplier JSONB DEFAULT ''{"landscape": 1.5, "portrait": 1}''::jsonb,
    size_multiplier JSONB DEFAULT ''{"large": 2, "small": 1}''::jsonb,
    is_active BOOLEAN DEFAULT true,
    metadata JSONB DEFAULT ''{}'',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO public.pricing_rules (rule_name, base_cost_per_second, orientation_multiplier, size_multiplier)
VALUES (
    ''default_video_pricing'',
    5,
    ''{"landscape": 1.5, "portrait": 1}''::jsonb,
    ''{"large": 2, "small": 1}''::jsonb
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
-- ============================================================
-- Migration 2: 行级安全策略（RLS）
-- ============================================================

ALTER TABLE public.credit_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;

-- 1. credit_accounts RLS
CREATE POLICY "Users can view own credit account"
    ON public.credit_accounts FOR SELECT
    USING (auth.uid() = user_id);

-- 2. credit_transactions RLS
CREATE POLICY "Users can view own transactions"
    ON public.credit_transactions FOR SELECT
    USING (auth.uid() = user_id);

-- 3. characters RLS
CREATE POLICY "Users can view own characters"
    ON public.characters FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own characters"
    ON public.characters FOR DELETE
    USING (auth.uid() = user_id);

-- 4. video_tasks RLS
CREATE POLICY "Users can view own video tasks"
    ON public.video_tasks FOR SELECT
    USING (auth.uid() = user_id);

-- 5. pricing_rules RLS
CREATE POLICY "All users can view pricing rules"
    ON public.pricing_rules FOR SELECT
    USING (is_active = true);

-- ============================================================
-- Migration 2 完成
-- ============================================================
-- ============================================================
-- Migration 3: 用户初始化
-- ============================================================

CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID REFERENCES auth.users ON DELETE CASCADE PRIMARY KEY,
    email TEXT,
    username TEXT,
    full_name TEXT,
    avatar_url TEXT,
    preferences JSONB DEFAULT ''{}''::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own profile"
    ON public.profiles FOR SELECT
    USING (auth.uid() = id);

CREATE POLICY "Users can update own profile"
    ON public.profiles FOR UPDATE
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

CREATE TRIGGER update_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    new_user_id UUID := NEW.id;
    new_user_email TEXT := NEW.email;
BEGIN
    INSERT INTO public.profiles (id, email)
    VALUES (new_user_id, new_user_email)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.credit_accounts (user_id, balance, total_earned)
    VALUES (new_user_id, 100, 100)
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO public.credit_transactions (
        user_id, idempotency_key, type, amount,
        balance_after, reserved_after,
        reference_type, status, completed_at
    ) VALUES (
        new_user_id,
        ''init_'' || new_user_id::TEXT,
        ''topup'',
        100,
        100,
        0,
        ''system'',
        ''completed'',
        NOW()
    ) ON CONFLICT (user_id, idempotency_key) DO NOTHING;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- Migration 3 完成
-- ============================================================
-- ============================================================
-- Migration 4: 积分操作RPC函数（原子化幂等）
-- ============================================================

-- 1. 预留积分（Reserve）
-- ⚠️ P0-6修正：先插流水（幂等判定），插成功才更新账户
-- ⚠️ P1-1修正：添加 v_result JSONB 变量避免类型不匹配
CREATE OR REPLACE FUNCTION public.reserve_credits(
    p_idempotency_key TEXT,
    p_cost INT,
    p_reference_type TEXT DEFAULT ''video_task'',
    p_reference_id TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_current_user_id UUID := auth.uid();
    v_account RECORD;
    v_available INT;
    v_result JSONB;
BEGIN
    -- 权限校验
    IF v_current_user_id IS NULL THEN
        RETURN jsonb_build_object(
            ''success'', false,
            ''error'', ''UNAUTHORIZED''
        );
    END IF;

    -- ⚠️ P0-1: 先加行锁并检查余额
    SELECT * INTO v_account
    FROM public.credit_accounts
    WHERE user_id = v_current_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            ''success'', false,
            ''error'', ''ACCOUNT_NOT_FOUND''
        );
    END IF;

    -- ⚠️ P0-1: 检查可用余额 (balance - reserved) >= cost
    v_available := v_account.balance - v_account.reserved;
    IF v_available < p_cost THEN
        RETURN jsonb_build_object(
            ''success'', false,
            ''error'', ''INSUFFICIENT_BALANCE'',
            ''available'', v_available,
            ''required'', p_cost
        );
    END IF;

    -- ⚠️ P0-6: CTE原子事务 - 先插流水（幂等判定），插成功才更新账户
    WITH ins AS (
        INSERT INTO public.credit_transactions (
            user_id, idempotency_key, type, amount,
            balance_after, reserved_after,
            reference_type, reference_id, status, completed_at
        ) VALUES (
            v_current_user_id,
            p_idempotency_key,
            ''reserve'',
            p_cost,
            v_account.balance,
            v_account.reserved + p_cost,
            p_reference_type,
            p_reference_id,
            ''completed'',
            NOW()
        )
        ON CONFLICT (user_id, idempotency_key) DO NOTHING
        RETURNING 1
    ),
    upd AS (
        UPDATE public.credit_accounts
        SET reserved = reserved + p_cost,
            updated_at = NOW()
        WHERE user_id = v_current_user_id
          AND EXISTS (SELECT 1 FROM ins)
        RETURNING balance, reserved
    )
    SELECT * INTO v_account FROM upd;

    -- 检查是否幂等重放
    IF NOT FOUND THEN
        -- ⚠️ P1-1: 幂等重放使用 v_result JSONB 变量
        SELECT row_to_json(t)::JSONB INTO v_result
        FROM (
            SELECT
                balance_after,
                reserved_after,
                ''already_reserved'' AS status,
                ''操作已执行（幂等重放）'' AS message
            FROM public.credit_transactions
            WHERE user_id = v_current_user_id
              AND idempotency_key = p_idempotency_key
              AND type = ''reserve''
            LIMIT 1
        ) t;

        RETURN v_result;
    END IF;

    -- 返回成功结果
    RETURN jsonb_build_object(
        ''success'', true,
        ''balance_after'', v_account.balance,
        ''reserved_after'', v_account.reserved,
        ''available_after'', v_account.balance - v_account.reserved
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth;

-- 2. 扣减积分（Capture）
-- ⚠️ P0-6修正：先插流水（幂等判定），插成功才更新账户
-- ⚠️ P1-1修正：添加 v_result JSONB 变量避免类型不匹配
-- ⚠️ P1-3修正：强制校验必须存在对应的 reserve 流水
CREATE OR REPLACE FUNCTION public.capture_credits(
    p_idempotency_key TEXT,
    p_cost INT,
    p_reference_type TEXT DEFAULT ''video_task'',
    p_reference_id TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_current_user_id UUID := auth.uid();
    v_account RECORD;
    v_result JSONB;
    v_reserve_exists INT;
BEGIN
    IF v_current_user_id IS NULL THEN
        RETURN jsonb_build_object(
            ''success'', false,
            ''error'', ''UNAUTHORIZED''
        );
    END IF;

    -- ⚠️ P1-3: 校验必须存在对应的 reserve 流水
    SELECT COUNT(*) INTO v_reserve_exists
    FROM public.credit_transactions
    WHERE user_id = v_current_user_id
      AND type = ''reserve''
      AND reference_type = p_reference_type
      AND reference_id = p_reference_id
      AND status = ''completed''
    LIMIT 1;

    IF v_reserve_exists = 0 THEN
        RETURN jsonb_build_object(
            ''success'', false,
            ''error'', ''NO_SUCH_RESERVE'',
            ''message'', ''未找到对应的预留流水，无法扣减''
        );
    END IF;

    -- ⚠️ P0-2: 先加行锁并检查冻结金额
    SELECT * INTO v_account
    FROM public.credit_accounts
    WHERE user_id = v_current_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            ''success'', false,
            ''error'', ''ACCOUNT_NOT_FOUND''
        );
    END IF;

    -- ⚠️ P0-2: 检查冻结金额 reserved >= cost
    IF v_account.reserved < p_cost THEN
        RETURN jsonb_build_object(
            ''success'', false,
            ''error'', ''INSUFFICIENT_RESERVED'',
            ''reserved'', v_account.reserved,
            ''required'', p_cost
        );
    END IF;

    -- ⚠️ P0-6: CTE原子事务 - 先插流水（幂等判定），插成功才更新账户
    WITH ins AS (
        INSERT INTO public.credit_transactions (
            user_id, idempotency_key, type, amount,
            balance_after, reserved_after,
            reference_type, reference_id, status, completed_at
        ) VALUES (
            v_current_user_id,
            p_idempotency_key || ''_capture'',
            ''capture'',
            p_cost,
            v_account.balance - p_cost,
            v_account.reserved - p_cost,
            p_reference_type,
            p_reference_id,
            ''completed'',
            NOW()
        )
        ON CONFLICT (user_id, idempotency_key) DO NOTHING
        RETURNING 1
    ),
    upd AS (
        UPDATE public.credit_accounts
        SET balance = balance - p_cost,
            reserved = reserved - p_cost,
            total_consumed = total_consumed + p_cost,
            updated_at = NOW()
        WHERE user_id = v_current_user_id
          AND EXISTS (SELECT 1 FROM ins)
        RETURNING balance, reserved
    )
    SELECT * INTO v_account FROM upd;

    -- 检查是否幂等重放
    IF NOT FOUND THEN
        -- ⚠️ P1-1: 幂等重放使用 v_result JSONB 变量
        SELECT row_to_json(t)::JSONB INTO v_result
        FROM (
            SELECT
                balance_after,
                reserved_after,
                ''already_captured'' AS status,
                ''操作已执行（幂等�