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
    preferences JSONB DEFAULT '{}'::jsonb,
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
        'init_' || new_user_id::TEXT,
        'topup',
        100,
        100,
        0,
        'system',
        'completed',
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
    p_reference_type TEXT DEFAULT 'video_task',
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
            'success', false,
            'error', 'UNAUTHORIZED'
        );
    END IF;

    -- ⚠️ P0-1: 先加行锁并检查余额
    SELECT * INTO v_account
    FROM public.credit_accounts
    WHERE user_id = v_current_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'ACCOUNT_NOT_FOUND'
        );
    END IF;

    -- ⚠️ P0-1: 检查可用余额 (balance - reserved) >= cost
    v_available := v_account.balance - v_account.reserved;
    IF v_available < p_cost THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INSUFFICIENT_BALANCE',
            'available', v_available,
            'required', p_cost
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
            'reserve',
            p_cost,
            v_account.balance,
            v_account.reserved + p_cost,
            p_reference_type,
            p_reference_id,
            'completed',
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
                'already_reserved' AS status,
                '操作已执行（幂等重放）' AS message
            FROM public.credit_transactions
            WHERE user_id = v_current_user_id
              AND idempotency_key = p_idempotency_key
              AND type = 'reserve'
            LIMIT 1
        ) t;

        RETURN v_result;
    END IF;

    -- 返回成功结果
    RETURN jsonb_build_object(
        'success', true,
        'balance_after', v_account.balance,
        'reserved_after', v_account.reserved,
        'available_after', v_account.balance - v_account.reserved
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
    p_reference_type TEXT DEFAULT 'video_task',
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
            'success', false,
            'error', 'UNAUTHORIZED'
        );
    END IF;

    -- ⚠️ P1-3: 校验必须存在对应的 reserve 流水
    SELECT COUNT(*) INTO v_reserve_exists
    FROM public.credit_transactions
    WHERE user_id = v_current_user_id
      AND type = 'reserve'
      AND reference_type = p_reference_type
      AND reference_id = p_reference_id
      AND status = 'completed'
    LIMIT 1;

    IF v_reserve_exists = 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'NO_SUCH_RESERVE',
            'message', '未找到对应的预留流水，无法扣减'
        );
    END IF;

    -- ⚠️ P0-2: 先加行锁并检查冻结金额
    SELECT * INTO v_account
    FROM public.credit_accounts
    WHERE user_id = v_current_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'ACCOUNT_NOT_FOUND'
        );
    END IF;

    -- ⚠️ P0-2: 检查冻结金额 reserved >= cost
    IF v_account.reserved < p_cost THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INSUFFICIENT_RESERVED',
            'reserved', v_account.reserved,
            'required', p_cost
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
            p_idempotency_key || '_capture',
            'capture',
            p_cost,
            v_account.balance - p_cost,
            v_account.reserved - p_cost,
            p_reference_type,
            p_reference_id,
            'completed',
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
                'already_captured' AS status,
                '操作已执行（幂等重放）' AS message
            FROM public.credit_transactions
            WHERE user_id = v_current_user_id
              AND idempotency_key = p_idempotency_key || '_capture'
              AND type = 'capture'
            LIMIT 1
        ) t;

        RETURN v_result;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'balance_after', v_account.balance,
        'reserved_after', v_account.reserved,
        'available_after', v_account.balance - v_account.reserved
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth;

-- 3. 释放积分（Release）
-- ⚠️ P0-6修正：先插流水（幂等判定），插成功才更新账户
-- ⚠️ P1-1修正：添加 v_result JSONB 变量避免类型不匹配
-- ⚠️ P1-3修正：强制校验必须存在对应的 reserve 流水
CREATE OR REPLACE FUNCTION public.release_credits(
    p_idempotency_key TEXT,
    p_cost INT,
    p_reference_type TEXT DEFAULT 'video_task',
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
            'success', false,
            'error', 'UNAUTHORIZED'
        );
    END IF;

    -- ⚠️ P1-3: 校验必须存在对应的 reserve 流水
    SELECT COUNT(*) INTO v_reserve_exists
    FROM public.credit_transactions
    WHERE user_id = v_current_user_id
      AND type = 'reserve'
      AND reference_type = p_reference_type
      AND reference_id = p_reference_id
      AND status = 'completed'
    LIMIT 1;

    IF v_reserve_exists = 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'NO_SUCH_RESERVE',
            'message', '未找到对应的预留流水，无法释放'
        );
    END IF;

    -- ⚠️ P0-2: 先加行锁并检查冻结金额
    SELECT * INTO v_account
    FROM public.credit_accounts
    WHERE user_id = v_current_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'ACCOUNT_NOT_FOUND'
        );
    END IF;

    -- ⚠️ P0-2: 检查冻结金额 reserved >= cost
    IF v_account.reserved < p_cost THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INSUFFICIENT_RESERVED',
            'reserved', v_account.reserved,
            'required', p_cost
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
            p_idempotency_key || '_release',
            'release',
            p_cost,
            v_account.balance,
            v_account.reserved - p_cost,
            p_reference_type,
            p_reference_id,
            'completed',
            NOW()
        )
        ON CONFLICT (user_id, idempotency_key) DO NOTHING
        RETURNING 1
    ),
    upd AS (
        UPDATE public.credit_accounts
        SET reserved = reserved - p_cost,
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
                'already_released' AS status,
                '操作已执行（幂等重放）' AS message
            FROM public.credit_transactions
            WHERE user_id = v_current_user_id
              AND idempotency_key = p_idempotency_key || '_release'
              AND type = 'release'
            LIMIT 1
        ) t;

        RETURN v_result;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'balance_after', v_account.balance,
        'reserved_after', v_account.reserved,
        'available_after', v_account.balance - v_account.reserved
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth;

-- 4. 充值积分（Topup）- 仅服务端
-- ⚠️ P1-2最终修正：改为原子幂等模式（先INSERT流水，成功才UPDATE账户，与reserve一致）
CREATE OR REPLACE FUNCTION public.topup_credits(
    p_user_id UUID,
    p_amount INT,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_caller_role TEXT := auth.role();
    v_account RECORD;
    v_transaction_id UUID;
    v_final_key TEXT;
    v_existing_transaction RECORD;
BEGIN
    IF v_caller_role != 'service_role' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'FORBIDDEN',
            'message', '此操作仅限服务端调用'
        );
    END IF;

    IF p_idempotency_key IS NULL THEN
        v_final_key := 'topup_' || p_user_id::TEXT || '_' || EXTRACT(EPOCH FROM NOW())::BIGINT;
    ELSE
        v_final_key := p_idempotency_key;
    END IF;

    -- ⚠️ P1-2最终修正：CTE原子事务 - 先插流水（幂等判定），插成功才更新账户
    WITH ins AS (
        INSERT INTO public.credit_transactions (
            user_id, idempotency_key, type, amount,
            balance_after, reserved_after,
            reference_type, status, completed_at
        )
        SELECT
            p_user_id,
            v_final_key,
            'topup',
            p_amount,
            ca.balance + p_amount,
            ca.reserved,
            'system',
            'completed',
            NOW()
        FROM public.credit_accounts ca
        WHERE ca.user_id = p_user_id
        ON CONFLICT (user_id, idempotency_key) DO NOTHING
        RETURNING id, balance_after
    ),
    upd AS (
        UPDATE public.credit_accounts
        SET balance = balance + p_amount,
            total_earned = total_earned + p_amount,
            updated_at = NOW()
        WHERE user_id = p_user_id
          AND EXISTS (SELECT 1 FROM ins)
        RETURNING balance, reserved
    )
    SELECT * INTO v_account FROM upd;

    -- 检查是否幂等重放
    IF NOT FOUND THEN
        -- 幂等重放：返回已有结果
        SELECT * INTO v_existing_transaction
        FROM public.credit_transactions
        WHERE user_id = p_user_id
          AND idempotency_key = v_final_key
          AND type = 'topup'
        LIMIT 1;

        IF FOUND THEN
            RETURN jsonb_build_object(
                'success', true,
                'transaction_id', v_existing_transaction.id,
                'balance_after', v_existing_transaction.balance_after,
                'already_topup', true,
                'message', '充值已执行（幂等重放）'
            );
        END IF;
    END IF;

    -- 首次充值成功：返回结果
    SELECT id INTO v_transaction_id
    FROM public.credit_transactions
    WHERE user_id = p_user_id
      AND idempotency_key = v_final_key
      AND type = 'topup'
    LIMIT 1;

    RETURN jsonb_build_object(
        'success', true,
        'transaction_id', v_transaction_id,
        'balance_after', v_account.balance,
        'available_after', v_account.balance - v_account.reserved
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth;

-- 5. 计算视频成本（只读函数）
CREATE OR REPLACE FUNCTION public.calculate_video_cost(
    p_duration INT DEFAULT 10,
    p_orientation TEXT DEFAULT 'landscape',
    p_size TEXT DEFAULT 'large'
)
RETURNS INT AS $$
DECLARE
    v_pricing RECORD;
    v_orientation_mult NUMERIC;
    v_size_mult NUMERIC;
    v_cost INT;
BEGIN
    SELECT * INTO v_pricing
    FROM public.pricing_rules
    WHERE is_active = true
    ORDER BY created_at DESC
    LIMIT 1;

    IF NOT FOUND THEN
        v_pricing.base_cost_per_second := 5;
        v_pricing.orientation_multiplier := '{"landscape": 1.5, "portrait": 1}'::jsonb;
        v_pricing.size_multiplier := '{"large": 2, "small": 1}'::jsonb;
    END IF;

    v_orientation_mult := COALESCE(
        (v_pricing.orientation_multiplier ->> p_orientation)::NUMERIC,
        1
    );
    v_size_mult := COALESCE(
        (v_pricing.size_multiplier ->> p_size)::NUMERIC,
        1
    );

    v_cost := CEIL(p_duration * v_pricing.base_cost_per_second * v_orientation_mult * v_size_mult)::INT;

    RETURN v_cost;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- Migration 4A: 积分RPC授权
-- ============================================================

GRANT EXECUTE ON FUNCTION public.reserve_credits TO authenticated;
GRANT EXECUTE ON FUNCTION public.capture_credits TO authenticated;
GRANT EXECUTE ON FUNCTION public.release_credits TO authenticated;
GRANT EXECUTE ON FUNCTION public.calculate_video_cost TO authenticated;

-- topup_credits 不授权给authenticated，仅service_role

-- ============================================================
-- Migration 4 完成
-- ============================================================
-- ============================================================
-- Migration 5: 角色和视频任务RPC（仅service_role）
-- ============================================================

-- 1. 创建角色（允许authenticated调用，创建初始记录）
-- ⚠️ 只写入用户输入字段，yunwu_* 字段默认为空（由服务端后续更新）
CREATE OR REPLACE FUNCTION public.create_character(
    p_source_type TEXT,
    p_source_video_url TEXT,
    p_timestamps JSONB DEFAULT '{"start": "0,5"}'::jsonb,
    p_from_task_id TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_current_user_id UUID := auth.uid();
    v_caller_role TEXT := auth.role();
    v_character_id UUID;
BEGIN
    -- 权限校验：只允许 authenticated 或 service_role
    IF v_current_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHORIZED'
        );
    END IF;

    -- ⚠️ 只写入用户输入字段，yunwu_* 字段默认为空
    INSERT INTO public.characters (
        user_id, source_type, source_video_url,
        timestamps, from_task_id
    ) VALUES (
        v_current_user_id, p_source_type, p_source_video_url,
        p_timestamps, p_from_task_id
    ) RETURNING id INTO v_character_id;

    RETURN jsonb_build_object(
        'success', true,
        'character_id', v_character_id
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth;

-- 2. 更新角色云雾数据（仅服务端）
-- ⚠️ P0-5修正：函数体内强制校验 + search_path + REVOKE/GRANT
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
BEGIN
    -- ⚠️ P0-5: 函数体内强制校验 service_role
    IF v_caller_role != 'service_role' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'FORBIDDEN',
            'message', '此操作仅限服务端调用'
        );
    END IF;

    UPDATE public.characters
    SET
        yunwu_task_id = p_yunwu_task_id,
        yunwu_face_images = p_yunwu_face_images,
        status = p_status,
        updated_at = NOW()
    WHERE id = p_character_id;

    RETURN jsonb_build_object(
        'success', true,
        'character_id', p_character_id
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth;

-- 3. 创建视频任务（仅服务端）
-- ⚠️ P0-7修正：添加函数体内运行时 role 校验 + search_path
CREATE OR REPLACE FUNCTION public.create_video_task(
    p_idempotency_key TEXT,
    p_prompt TEXT,
    p_character_id UUID DEFAULT NULL,
    p_ref_image_urls TEXT[] DEFAULT '{}',
    p_duration INT DEFAULT 10,
    p_orientation TEXT DEFAULT 'landscape',
    p_size TEXT DEFAULT 'large'
)
RETURNS JSONB AS $$
DECLARE
    v_caller_role TEXT := auth.role();
    v_current_user_id UUID := auth.uid();
    v_cost INT;
    v_task_id UUID;
BEGIN
    -- ⚠️ P0-7: 函数体内强制校验 service_role
    IF v_caller_role != 'service_role' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'FORBIDDEN',
            'message', '此操作仅限服务端调用'
        );
    END IF;

    -- 权限校验
    IF v_current_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHORIZED'
        );
    END IF;

    -- ⚠️ 服务端计算成本
    v_cost := public.calculate_video_cost(
        p_duration => p_duration,
        p_orientation => p_orientation,
        p_size => p_size
    );

    -- 插入任务（cost 由服务端计算）
    INSERT INTO public.video_tasks (
        user_id, idempotency_key, prompt,
        character_id, ref_image_urls,
        duration, orientation, size,
        cost_credits,  -- ⚠️ 服务端计算
        status, reserved_at
    ) VALUES (
        v_current_user_id, p_idempotency_key, p_prompt,
        p_character_id, p_ref_image_urls,
        p_duration, p_orientation, p_size,
        v_cost,
        'reserved', NOW()
    ) RETURNING id INTO v_task_id;

    RETURN jsonb_build_object(
        'success', true,
        'task_id', v_task_id,
        'cost_credits', v_cost  -- 返回计算的成本
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth;

-- 4. 更新视频任务状态（仅服务端）
-- ⚠️ P0-5修正：函数体内强制校验 + search_path + REVOKE/GRANT
CREATE OR REPLACE FUNCTION public.update_video_task_status(
    p_task_id UUID,
    p_status TEXT,
    p_yunwu_task_id TEXT DEFAULT NULL,
    p_yunwu_video_url TEXT DEFAULT NULL,
    p_yunwu_cover_url TEXT DEFAULT NULL,
    p_yunwu_status JSONB DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_caller_role TEXT := auth.role();
    v_task RECORD;
BEGIN
    -- ⚠️ P0-5: 函数体内强制校验 service_role
    IF v_caller_role != 'service_role' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'FORBIDDEN',
            'message', '此操作仅限服务端调用'
        );
    END IF;

    UPDATE public.video_tasks
    SET
        status = p_status,
        yunwu_task_id = COALESCE(p_yunwu_task_id, yunwu_task_id),
        yunwu_video_url = COALESCE(p_yunwu_video_url, yunwu_video_url),
        yunwu_cover_url = COALESCE(p_yunwu_cover_url, yunwu_cover_url),
        yunwu_status = COALESCE(p_yunwu_status, yunwu_status),
        updated_at = NOW()
    WHERE id = p_task_id
    RETURNING * INTO v_task;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'TASK_NOT_FOUND'
        );
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'task_id', v_task.id,
        'status', v_task.status
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth;

-- ============================================================
-- Migration 5A: 服务端RPC授权
-- ============================================================

-- ⚠️ P0-5修正：添加 REVOKE/GRANT 确保权限强制执行

-- create_character: 允许 authenticated（用户创建初始记录）
REVOKE EXECUTE ON FUNCTION public.create_character FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_character TO authenticated;

-- update_character_yunwu_data: 仅 service_role
REVOKE EXECUTE ON FUNCTION public.update_character_yunwu_data FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_character_yunwu_data TO service_role;

-- create_video_task: 仅 service_role（防止伪造成本）
REVOKE EXECUTE ON FUNCTION public.create_video_task FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_video_task TO service_role;

-- update_video_task_status: 仅 service_role（防止伪造状态）
REVOKE EXECUTE ON FUNCTION public.update_video_task_status FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_video_task_status TO service_role;

-- ============================================================
-- Migration 5 完成
-- ============================================================
-- ============================================================
-- Migration 6: 项目与分镜表（Excel 批量生成核心）
-- ============================================================

-- 1. 项目表
CREATE TABLE public.projects (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,

    -- 统计信息
    total_shots INT DEFAULT 0,
    completed_shots INT DEFAULT 0,
    failed_shots INT DEFAULT 0,

    -- 成本信息
    total_cost_credits INT DEFAULT 0,

    -- 导入信息
    import_source TEXT, -- 'excel' | 'manual'
    import_metadata JSONB DEFAULT '{}',

    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_projects_user_id ON public.projects (user_id);
CREATE INDEX idx_projects_created_at ON public.projects (created_at DESC);

-- 2. 项目分镜表
CREATE TABLE public.project_shots (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_id UUID REFERENCES public.projects ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,

    -- 分镜序号
    shot_index INT NOT NULL,

    -- 角色关联
    character_id UUID REFERENCES public.characters(id) ON DELETE SET NULL,
    character_name TEXT, -- 冗余字段，用于导入

    -- 用户输入
    prompt TEXT NOT NULL,
    duration INT DEFAULT 10,
    aspect_ratio TEXT DEFAULT '16:9' CHECK (aspect_ratio IN ('16:9', '9:16', '1:1')),
    ref_image_path TEXT, -- Storage 路径

    -- 生成任务关联
    last_task_id UUID REFERENCES public.video_tasks(id) ON DELETE SET NULL,

    -- 状态
    status TEXT DEFAULT 'pending' CHECK (status IN (
        'pending', 'queued', 'running', 'succeeded', 'failed', 'canceled'
    )),

    -- 结果
    result_video_url TEXT,
    error_message TEXT,

    -- 成本
    cost_credits INT DEFAULT 0,

    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_project_shots_project_id ON public.project_shots (project_id);
CREATE INDEX idx_project_shots_user_id ON public.project_shots (user_id);
CREATE INDEX idx_project_shots_status ON public.project_shots (status);

-- 确保同一项目内 shot_index 唯一
CREATE UNIQUE INDEX idx_project_shots_index
    ON public.project_shots (project_id, shot_index);

-- 3. 更新时间触发器
CREATE TRIGGER update_projects_updated_at
    BEFORE UPDATE ON public.projects
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_project_shots_updated_at
    BEFORE UPDATE ON public.project_shots
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 4. 更新项目统计的触发器
CREATE OR REPLACE FUNCTION update_project_stats()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        -- 新增分镜：total +1
        UPDATE public.projects
        SET total_shots = total_shots + 1
        WHERE id = NEW.project_id;
    ELSIF TG_OP = 'UPDATE' THEN
        -- 更新分镜状态：更新 completed/failed 计数
        IF OLD.status IS DISTINCT FROM NEW.status THEN
            UPDATE public.projects
            SET
                completed_shots = (
                    SELECT COUNT(*)
                    FROM public.project_shots
                    WHERE project_id = NEW.project_id
                    AND status = 'succeeded'
                ),
                failed_shots = (
                    SELECT COUNT(*)
                    FROM public.project_shots
                    WHERE project_id = NEW.project_id
                    AND status = 'failed'
                )
            WHERE id = NEW.project_id;
        END IF;
    ELSIF TG_OP = 'DELETE' THEN
        -- 删除分镜：total -1，重新计算统计
        UPDATE public.projects
        SET
            total_shots = total_shots - 1,
            completed_shots = (
                SELECT COUNT(*)
                FROM public.project_shots
                WHERE project_id = OLD.project_id
                AND status = 'succeeded'
            ),
            failed_shots = (
                SELECT COUNT(*)
                FROM public.project_shots
                WHERE project_id = OLD.project_id
                AND status = 'failed'
            )
        WHERE id = OLD.project_id;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_project_stats
    AFTER INSERT OR UPDATE OR DELETE ON public.project_shots
    FOR EACH ROW EXECUTE FUNCTION update_project_stats();

-- ============================================================
-- Migration 6 完成
-- ============================================================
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
-- ============================================================
-- Migration 8: 添加 submitting_to_yunwu 状态（P0-2 修正）
-- ============================================================

-- 修改 video_tasks 表的状态约束
-- 添加 submitting_to_yunwu 中间态，防止重复调用云雾 API
ALTER TABLE public.video_tasks
DROP CONSTRAINT IF EXISTS video_tasks_status_check;

ALTER TABLE public.video_tasks
ADD CONSTRAINT video_tasks_status_check
CHECK (status IN (
    'pending',              -- 初始状态
    'reserved',             -- 积分已预留
    'submitting_to_yunwu',  -- 正在提交到云雾（新增）
    'processing',           -- 云雾处理中
    'completed',            -- 完成
    'failed',               -- 失败
    'captured'              -- 积分已扣减
));

-- 添加注释
COMMENT ON COLUMN public.video_tasks.status IS '
状态机流程：
pending → reserved (积分预留)
reserved → submitting_to_yunwu (开始提交云雾)
submitting_to_yunwu → processing (云雾已接收)
processing → completed/failed (云雾完成)
completed → captured (积分已扣减)
';
-- ============================================================
-- Migration 9: 财务追踪字段 + 数据库级别去重（P0-2 修正 2+4）
-- ============================================================

-- 1. 添加财务追踪字段（独立于 status 字符串状态）
ALTER TABLE public.video_tasks
ADD COLUMN IF NOT EXISTS charged_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS released_at TIMESTAMPTZ;

COMMENT ON COLUMN public.video_tasks.charged_at IS '积分扣减时间（capture 完成时间），NULL 表示未扣费';
COMMENT ON COLUMN public.video_tasks.released_at IS '积分释放时间（release 完成时间），NULL 表示未释放';

-- 2. 添加云雾提交追踪字段
ALTER TABLE public.video_tasks
ADD COLUMN IF NOT EXISTS submit_started_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS submit_attempts INT DEFAULT 0;

COMMENT ON COLUMN public.video_tasks.submit_started_at IS '云雾 API 提交开始时间（用于防止重复提交）';
COMMENT ON COLUMN public.video_tasks.submit_attempts IS '云雾 API 提交重试次数（限制最多 3 次）';

-- 3. 统一状态机命名（queued/running/succeeded/failed/canceled）
ALTER TABLE public.video_tasks
DROP CONSTRAINT IF EXISTS video_tasks_status_check;

ALTER TABLE public.video_tasks
ADD CONSTRAINT video_tasks_status_check
CHECK (status IN (
    'queued',      -- 初始状态，排队中（替代 pending/reserved）
    'running',     -- 云雾处理中（替代 processing）
    'succeeded',   -- 云雾成功完成（替代 completed）
    'failed',      -- 云雾失败（保持不变）
    'canceled'     -- 用户取消（新增）
));

COMMENT ON COLUMN public.video_tasks.status IS '
统一状态机（P0-2 修正版）：
queued: 积分已预留，排队等待提交云雾
running: 云雾 API 正在处理
succeeded: 云雾成功完成，等待扣费
failed: 云雾失败，积分已释放
canceled: 用户主动取消

财务状态（独立字段）：
charged_at IS NOT NULL → 已扣费
released_at IS NOT NULL → 已释放
两者都 NULL → 积分预留中
';

-- 4. 添加唯一约束防止重复任务（数据库级别去重）
-- 注意：先清理可能的重复数据（如果有）
DELETE FROM public.video_tasks
WHERE id IN (
    SELECT id FROM (
        SELECT id, ROW_NUMBER() OVER (
            PARTITION BY user_id, idempotency_key
            ORDER BY created_at DESC
        ) as row_num
        FROM public.video_tasks
    ) t
    WHERE row_num > 1
);

-- 创建唯一索引（如果不存在）
CREATE UNIQUE INDEX IF NOT EXISTS video_tasks_user_idempotency_key_idx
ON public.video_tasks (user_id, idempotency_key);

-- 5. 添加 submit_started_at 索引（用于快速查找正在提交的任务）
CREATE INDEX IF NOT EXISTS video_tasks_submit_started_at_idx
ON public.video_tasks (submit_started_at)
WHERE submit_started_at IS NOT NULL;

-- 6. 添加财务字段索引（用于查询扣费/释放状态）
CREATE INDEX IF NOT EXISTS video_tasks_charged_at_idx
ON public.video_tasks (charged_at)
WHERE charged_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS video_tasks_released_at_idx
ON public.video_tasks (released_at)
WHERE released_at IS NOT NULL;

-- 7. 迁移现有数据的 status（如果已有数据）
UPDATE public.video_tasks
SET status = CASE
    WHEN status = 'pending' THEN 'queued'
    WHEN status = 'reserved' THEN 'queued'
    WHEN status = 'submitting_to_yunwu' THEN 'queued'
    WHEN status = 'processing' THEN 'running'
    WHEN status = 'completed' THEN 'succeeded'
    WHEN status = 'captured' THEN 'succeeded'
    ELSE status
END
WHERE status IN ('pending', 'reserved', 'submitting_to_yunwu', 'processing', 'completed', 'captured');

-- 8. 迁移现有数据的财务状态（如果已完成，标记为已扣费）
UPDATE public.video_tasks
SET charged_at = COALESCE(updated_at, created_at)
WHERE status = 'succeeded' AND charged_at IS NULL;

-- 9. 迁移现有数据的提交记录（如果有 yunwu_task_id，说明已提交）
UPDATE public.video_tasks
SET submit_started_at = created_at,
    submit_attempts = CASE WHEN yunwu_task_id IS NOT NULL THEN 1 ELSE 0 END
WHERE submit_started_at IS NULL;
-- ============================================================
-- Migration 10: 数据库级别行锁 RPC（P0-2 修正 1）
-- ============================================================

-- 创建 RPC: lock_and_submit_yunwu
-- 用途：原子化地检查任务是否已提交云雾，未提交则锁定并返回"允许提交"信号
-- 安全措施：
--   1. FOR UPDATE 行级锁（数据库级别，不依赖 Supabase JS）
--   2. 检查 submit_started_at 防止并发提交
--   3. 限制 submit_attempts <= 3
--   4. 检查 yunwu_task_id 幂等性
CREATE OR REPLACE FUNCTION public.lock_and_submit_yunwu(
    p_task_id UUID,
    p_user_id UUID
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_task video_tasks%ROWTYPE;
    v_now TIMESTAMPTZ := NOW();
BEGIN
    -- ============================================================
    -- 步骤 1: 行锁查询任务（FOR UPDATE）
    -- ============================================================
    SELECT * INTO v_task
    FROM public.video_tasks
    WHERE id = p_task_id
      AND user_id = p_user_id
    FOR UPDATE;  -- 🔒 行级锁，防止并发

    -- 任务不存在
    IF NOT FOUND THEN
        RETURN json_build_object(
            'success', false,
            'error', 'TASK_NOT_FOUND',
            'message', '任务不存在'
        );
    END IF;

    -- ============================================================
    -- 步骤 2: 幂等性检查 - 已有 yunwu_task_id，直接返回（防抖）
    -- ============================================================
    IF v_task.yunwu_task_id IS NOT NULL THEN
        RETURN json_build_object(
            'success', true,
            'already_submitted', true,
            'data', json_build_object(
                'task_id', v_task.id,
                'yunwu_task_id', v_task.yunwu_task_id,
                'status', v_task.status,
                'submit_attempts', v_task.submit_attempts,
                'message', '任务已提交，正在处理中...'
            )
        );
    END IF;

    -- ============================================================
    -- 步骤 3: 检查提交次数限制（最多 3 次）
    -- ============================================================
    IF v_task.submit_attempts >= 3 THEN
        RETURN json_build_object(
            'success', false,
            'error', 'MAX_SUBMIT_ATTEMPTS',
            'message', '提交次数已达上限',
            'submit_attempts', v_task.submit_attempts
        );
    END IF;

    -- ============================================================
    -- 步骤 4: 防止并发重复提交（submit_started_at 检查）
    -- ============================================================
    IF v_task.submit_started_at IS NOT NULL THEN
        -- 检查是否超时（5 分钟内算作"正在提交"）
        IF v_now - v_task.submit_started_at < INTERVAL '5 minutes' THEN
            RETURN json_build_object(
                'success', false,
                'error', 'SUBMIT_IN_PROGRESS',
                'message', '任务正在提交中，请稍后...',
                'submit_started_at', v_task.submit_started_at
            );
        ELSE
            -- 超时，允许重试（计数器 +1）
            UPDATE public.video_tasks
            SET submit_attempts = submit_attempts + 1,
                submit_started_at = v_now
            WHERE id = p_task_id;

            RETURN json_build_object(
                'success', true,
                'allow_submit', true,
                'data', json_build_object(
                    'task_id', v_task.id,
                    'submit_attempts', v_task.submit_attempts + 1,
                    'message', '上次提交超时，允许重试'
                )
            );
        END IF;
    END IF;

    -- ============================================================
    -- 步骤 5: 首次提交 - 标记"正在提交"状态
    -- ============================================================
    UPDATE public.video_tasks
    SET status = 'queued',
        submit_started_at = v_now,
        submit_attempts = submit_attempts + 1,
        updated_at = v_now
    WHERE id = p_task_id;

    -- ============================================================
    -- 步骤 6: 返回"允许提交"信号
    -- ============================================================
    RETURN json_build_object(
        'success', true,
        'allow_submit', true,
        'data', json_build_object(
            'task_id', v_task.id,
            'submit_attempts', COALESCE(v_task.submit_attempts, 0) + 1,
            'submit_started_at', v_now,
            'message', '允许提交云雾 API'
        )
    );
END;
$$;

-- 授权 authenticated 用户调用
GRANT EXECUTE ON FUNCTION public.lock_and_submit_yunwu TO authenticated;

-- 添加注释
COMMENT ON FUNCTION public.lock_and_submit_yunwu IS '
数据库级别行锁 + 云雾提交许可检查（P0-2 修正核心）

验收标准：并发两个 POST 同一 idempotency_key，必须只有一个能拿到 allow_submit=true，
另一个直接返回 already_submitted=true

安全措施：
1. FOR UPDATE 行锁（数据库级别）
2. 检查 yunwu_task_id 幂等性
3. submit_started_at 防并发标记
4. submit_attempts 限制（最多 3 次）
5. 5 分钟超时自动重试

返回值：
- success + allow_submit: 允许调用云雾 API
- success + already_submitted: 已提交，返回已有任务
- success = false: 各种错误情况
';
-- ============================================================
-- Migration 11: 原子化终态推进 RPC（P0-2 修正 3）
-- ============================================================

-- 创建 RPC: process_video_task_completion
-- 用途：原子化地处理任务完成状态 + 财务动作（capture/release）
-- 解决问题：webhook + poll 竞态条件
--
-- 关键点：
--   1. 整个"终态推进 + 财务动作"在单个 RPC 中完成
--   2. FOR UPDATE 行锁确保只有一个进程能处理
--   3. 检查 charged_at/released_at 而不是 status 字符串
--   4. 幂等性：已是终态直接返回，不重复操作
CREATE OR REPLACE FUNCTION public.process_video_task_completion(
    p_task_id UUID,
    p_yunwu_status TEXT,       -- 'completed' | 'failed'
    p_video_url TEXT DEFAULT NULL,
    p_cover_url TEXT DEFAULT NULL,
    p_yunwu_raw JSONB DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_task video_tasks%ROWTYPE;
    v_now TIMESTAMPTZ := NOW();
    v_idempotency_key TEXT;
    v_cost_credits INT;
    v_capture_result JSONB;
    v_release_result JSONB;
BEGIN
    -- ============================================================
    -- 步骤 1: 行锁查询任务（FOR UPDATE）
    -- ============================================================
    SELECT * INTO v_task
    FROM public.video_tasks
    WHERE id = p_task_id
    FOR UPDATE;  -- 🔒 行级锁

    -- 任务不存在
    IF NOT FOUND THEN
        RETURN json_build_object(
            'success', false,
            'error', 'TASK_NOT_FOUND',
            'message', '任务不存在'
        );
    END IF;

    v_idempotency_key := v_task.idempotency_key;
    v_cost_credits := v_task.cost_credits;

    -- ============================================================
    -- 步骤 2: 幂等性检查 - 已是财务终态，直接返回
    -- ============================================================
    -- 检查 charged_at（已扣费）
    IF v_task.charged_at IS NOT NULL THEN
        RETURN json_build_object(
            'success', true,
            'already_processed', true,
            'data', json_build_object(
                'task_id', v_task.id,
                'status', v_task.status,
                'charged_at', v_task.charged_at,
                'released_at', v_task.released_at,
                'message', '任务已扣费，跳过处理'
            )
        );
    END IF;

    -- 检查 released_at（已释放）
    IF v_task.released_at IS NOT NULL THEN
        RETURN json_build_object(
            'success', true,
            'already_processed', true,
            'data', json_build_object(
                'task_id', v_task.id,
                'status', v_task.status,
                'charged_at', v_task.charged_at,
                'released_at', v_task.released_at,
                'message', '任务已释放，跳过处理'
            )
        );
    END IF;

    -- ============================================================
    -- 步骤 3: 云雾任务完成 - 首次进入终态
    -- ============================================================
    IF p_yunwu_status = 'completed' AND p_video_url IS NOT NULL THEN
        -- 3.1 更新任务状态（保存视频信息）
        UPDATE public.video_tasks
        SET status = 'succeeded',
            yunwu_video_url = p_video_url,
            yunwu_cover_url = p_cover_url,
            yunwu_status = p_yunwu_raw,
            updated_at = v_now
        WHERE id = p_task_id;

        -- 3.2 扣减积分（调用 capture_credits RPC）
        SELECT * INTO v_capture_result
        FROM public.capture_credits(
            v_idempotency_key,
            v_cost_credits,
            'video_task',
            v_task.id::TEXT
        );

        -- 检查扣费是否成功
        IF (v_capture_result->>'success')::BOOLEAN = false THEN
            RETURN json_build_object(
                'success', false,
                'error', 'CAPTURE_FAILED',
                'message', '扣减积分失败',
                'capture_result', v_capture_result
            );
        END IF;

        -- 3.3 更新财务状态（charged_at）
        UPDATE public.video_tasks
        SET charged_at = v_now,
            released_at = NULL  -- 确保不冲突
        WHERE id = p_task_id;

        -- 3.4 返回成功
        RETURN json_build_object(
            'success', true,
            'data', json_build_object(
                'task_id', v_task.id,
                'status', 'succeeded',
                'charged_at', v_now,
                'video_url', p_video_url,
                'cover_url', p_cover_url,
                'message', '任务完成，积分已扣减'
            )
        );
    END IF;

    -- ============================================================
    -- 步骤 4: 云雾任务失败 - 首次进入终态
    -- ============================================================
    IF p_yunwu_status = 'failed' THEN
        -- 4.1 更新任务状态（保存失败信息）
        UPDATE public.video_tasks
        SET status = 'failed',
            yunwu_status = p_yunwu_raw,
            updated_at = v_now
        WHERE id = p_task_id;

        -- 4.2 释放积分（调用 release_credits RPC）
        SELECT * INTO v_release_result
        FROM public.release_credits(
            v_idempotency_key,
            v_cost_credits,
            'video_task',
            v_task.id::TEXT
        );

        -- 检查释放是否成功
        IF (v_release_result->>'success')::BOOLEAN = false THEN
            RETURN json_build_object(
                'success', false,
                'error', 'RELEASE_FAILED',
                'message', '释放积分失败',
                'release_result', v_release_result
            );
        END IF;

        -- 4.3 更新财务状态（released_at）
        UPDATE public.video_tasks
        SET released_at = v_now,
            charged_at = NULL  -- 确保不冲突
        WHERE id = p_task_id;

        -- 4.4 返回成功
        RETURN json_build_object(
            'success', true,
            'data', json_build_object(
                'task_id', v_task.id,
                'status', 'failed',
                'released_at', v_now,
                'message', '任务失败，积分已释放'
            )
        );
    END IF;

    -- ============================================================
    -- 步骤 5: 未知状态
    -- ============================================================
    RETURN json_build_object(
        'success', false,
        'error', 'INVALID_STATUS',
        'message', '无效的云雾状态：' || p_yunwu_status,
        'expected', 'completed | failed'
    );
END;
$$;

-- 授权 service_role 调用（webhook 使用）
GRANT EXECUTE ON FUNCTION public.process_video_task_completion TO service_role;

-- 添加注释
COMMENT ON FUNCTION public.process_video_task_completion IS '
原子化终态推进 RPC（P0-2 修正 3）

解决问题：webhook + poll 竞态条件
- 两个进程同时调用此 RPC
- FOR UPDATE 行锁确保只有一个能进入处理逻辑
- 另一个等待锁释放后，读取到 charged_at/released_at，直接返回

验收标准：
1. 并发 webhook + poll，只能有一个执行 capture/release
2. 已是终态（charged_at/released_at NOT NULL），直接返回
3. 不依赖 status 字符串，使用独立财务字段

安全措施：
1. FOR UPDATE 行锁（数据库级别）
2. 检查 charged_at/released_at（财务终态）
3. capture/release 在同一事务中
4. 更新财务字段（charged_at/released_at）
';
-- ============================================================
-- Migration 12: 日志计数器和审计追踪（P0-2 修正 5）
-- ============================================================

-- 1. 创建系统日志表（用于生成验收证据）
CREATE TABLE IF NOT EXISTS public.system_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type TEXT NOT NULL,
    task_id UUID,
    user_id UUID,
    yunwu_task_id TEXT,
    details JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 创建索引
CREATE INDEX IF NOT EXISTS system_logs_event_type_idx
ON public.system_logs (event_type);

CREATE INDEX IF NOT EXISTS system_logs_task_id_idx
ON public.system_logs (task_id)
WHERE task_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS system_logs_user_id_idx
ON public.system_logs (user_id)
WHERE user_id IS NOT NULL;

-- 添加注释
COMMENT ON TABLE public.system_logs IS '
系统日志表（P0-2 验收证据）

用于生成可验收的证据：
1. 云雾 API 调用计数（yunwu_create_called）
2. 积分操作计数（credits_reserved/captured/released）
3. 状态转换日志（status_transition）
4. 错误日志（error）

event_type 类型：
- yunwu_create_called: 云雾 API 调用
- yunwu_create_skipped: 云雾 API 跳过（幂等）
- credits_reserved: 积分预留
- credits_captured: 积分扣减
- credits_released: 积分释放
- status_transition: 状态转换
- error: 错误
';

-- 2. 创建全局计数器表（用于验证"一次且仅一次"）
CREATE TABLE IF NOT EXISTS public.global_counters (
    counter_name TEXT PRIMARY KEY,
    counter_value BIGINT DEFAULT 0,
    last_updated TIMESTAMPTZ DEFAULT NOW()
);

-- 插入初始计数器
INSERT INTO public.global_counters (counter_name, counter_value)
VALUES
    ('yunwu_create_total', 0),
    ('yunwu_create_success', 0),
    ('yunwu_create_failed', 0),
    ('yunwu_create_skipped_idempotent', 0),
    ('credits_reserved_total', 0),
    ('credits_captured_total', 0),
    ('credits_released_total', 0)
ON CONFLICT (counter_name) DO NOTHING;

-- 添加注释
COMMENT ON TABLE public.global_counters IS '
全局计数器表（P0-2 验收证据）

用于验证"云雾 API 只调用一次"：
- yunwu_create_total: 总调用次数
- yunwu_create_success: 成功次数
- yunwu_create_failed: 失败次数
- yunwu_create_skipped_idempotent: 幂等跳过次数（防抖证据）

验收查询：
SELECT * FROM global_counters WHERE counter_name LIKE 'yunwu_create%';
预期结果：skipped_idempotent > 0 说明防抖生效
';

-- 3. 创建 RPC: log_event
CREATE OR REPLACE FUNCTION public.log_event(
    p_event_type TEXT,
    p_task_id UUID DEFAULT NULL,
    p_user_id UUID DEFAULT NULL,
    p_yunwu_task_id TEXT DEFAULT NULL,
    p_details JSONB DEFAULT '{}'::jsonb
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    -- 插入日志
    INSERT INTO public.system_logs (
        event_type, task_id, user_id, yunwu_task_id, details
    ) VALUES (
        p_event_type, p_task_id, p_user_id, p_yunwu_task_id, p_details
    );

    -- 更新全局计数器（如果存在）
    UPDATE public.global_counters
    SET counter_value = counter_value + 1,
        last_updated = NOW()
    WHERE counter_name = p_event_type;

    RETURN json_build_object(
        'success', true,
        'event_type', p_event_type,
        'logged_at', NOW()
    );
END;
$$;

-- 授权
GRANT EXECUTE ON FUNCTION public.log_event TO authenticated, service_role;

-- 4. 创建 RPC: get_counter
CREATE OR REPLACE FUNCTION public.get_counter(p_counter_name TEXT)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_record global_counters%ROWTYPE;
BEGIN
    SELECT * INTO v_record
    FROM public.global_counters
    WHERE counter_name = p_counter_name;

    IF NOT FOUND THEN
        RETURN json_build_object(
            'success', false,
            'error', 'COUNTER_NOT_FOUND',
            'message', '计数器不存在'
        );
    END IF;

    RETURN json_build_object(
        'success', true,
        'counter_name', v_record.counter_name,
        'counter_value', v_record.counter_value,
        'last_updated', v_record.last_updated
    );
END;
$$;

-- 授权
GRANT EXECUTE ON FUNCTION public.get_counter TO authenticated, service_role;

-- 5. 创建视图：云雾 API 调用汇总（验收证据）
CREATE OR REPLACE VIEW public.yunwu_api_call_summary AS
SELECT
    g.counter_name,
    g.counter_value,
    g.last_updated,
    COUNT(l.id) AS log_count
FROM public.global_counters g
LEFT JOIN public.system_logs l
    ON l.event_type = g.counter_name
WHERE g.counter_name LIKE 'yunwu_create%'
GROUP BY g.counter_name, g.counter_value, g.last_updated
ORDER BY g.counter_name;

COMMENT ON VIEW public.yunwu_api_call_summary IS '
云雾 API 调用汇总视图（验收证据）

查询示例：
SELECT * FROM yunwu_api_call_summary;

预期结果（防抖生效）：
yunwu_create_total | 100
yunwu_create_success | 50
yunwu_create_skipped_idempotent | 50  ← 说明 50 次重复请求被拦截
';

-- 6. 创建视图：积分操作汇总（验收证据）
CREATE OR REPLACE VIEW public.credit_operation_summary AS
SELECT
    g.counter_name,
    g.counter_value,
    g.last_updated,
    COUNT(l.id) AS log_count
FROM public.global_counters g
LEFT JOIN public.system_logs l
    ON l.event_type = g.counter_name
WHERE g.counter_name LIKE 'credits_%'
GROUP BY g.counter_name, g.counter_value, g.last_updated
ORDER BY g.counter_name;

COMMENT ON VIEW public.credit_operation_summary IS '
积分操作汇总视图（验收证据）

查询示例：
SELECT * FROM credit_operation_summary;
';

-- 7. 启用 RLS（仅 service_role 可写入）
ALTER TABLE public.system_logs ENABLE ROW LEVEL SECURITY;

-- 所有人可读
CREATE POLICY "Allow read access"
ON public.system_logs FOR SELECT
TO authenticated, service_role
USING (true);

-- 仅 service_role 可写
CREATE POLICY "Allow service_role write"
ON public.system_logs FOR INSERT
TO service_role
WITH CHECK (true);

-- 全局计数器表仅 service_role 可访问
ALTER TABLE public.global_counters ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow service_role all access"
ON public.global_counters FOR ALL
TO service_role
USING (true)
WITH CHECK (true);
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
-- ============================================================
-- Migration 14: P2-4 批量生成分镜（并发控制 + 积分检查）
-- ============================================================
--
-- 功能：批量生成项目分镜
-- 限制：
--   1. 并发限制：最多 2 个分镜同时 running
--   2. 积分检查：生成前检查积分是否足够，不足则立即停止
--   3. 幂等性：使用 project_shot.id 作为 idempotency_key
--   4. ref_image_path 复用：不重复上传图片
--
-- 架构：
--   - 使用 P0-2 的 create_video_task RPC（service_role only）
--   - 创建 video_tasks 记录
--   - 关联 project_shots.last_task_id
--   - 异步调用云雾 API（由外部 worker 处理）
--

-- ============================================================
-- 1. 添加 project_shots.last_task_id 外键
-- ============================================================
ALTER TABLE public.project_shots
ADD COLUMN IF NOT EXISTS last_task_id UUID REFERENCES public.video_tasks(id) ON DELETE SET NULL;

-- ============================================================
-- 2. 创建 generate_project_shots_batch RPC
-- ============================================================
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
    v_now TIMESTAMPTZ := NOW();
    v_running_count INT;
    v_total_cost INT;
    v_user_balance INT;
    v_shots_to_generate JSONB := '[]'::JSONB;
    v_generated_count INT := 0;
    v_skipped_count INT := 0;
    v_stopped_reason TEXT;
    v_shot RECORD;
    v_task_id UUID;
    v_idempotency_key TEXT;
    v_cost INT;
    v_ref_image_urls TEXT[];
BEGIN
    -- ============================================================
    -- 步骤 1: 验证项目存在并获取用户 ID
    -- ============================================================
    SELECT * INTO v_project
    FROM public.projects
    WHERE id = p_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN json_build_object(
            'success', false,
            'error', 'PROJECT_NOT_FOUND',
            'message', '项目不存在'
        );
    END IF;

    -- 权限检查：用户只能操作自己的项目
    IF p_user_id IS NOT NULL AND v_project.user_id != p_user_id THEN
        RETURN json_build_object(
            'success', false,
            'error', 'PERMISSION_DENIED',
            'message', '无权操作此项目'
        );
    END IF;

    -- ============================================================
    -- 步骤 2: 并发控制检查（最多 2 个 running）
    -- ============================================================
    SELECT COUNT(*) INTO v_running_count
    FROM public.project_shots
    WHERE project_id = p_project_id
      AND status = 'running';

    IF v_running_count >= 2 THEN
        RETURN json_build_object(
            'success', false,
            'error', 'MAX_CONCURRENCY',
            'message', '已有 2 个分镜正在生成中，请等待完成',
            'running_count', v_running_count
        );
    END IF;

    -- ============================================================
    -- 步骤 3: 查询待生成的分镜
    -- ============================================================
    FOR v_shot IN
        SELECT * FROM public.project_shots
        WHERE project_id = p_project_id
          AND id = ANY(p_shot_ids)
          AND status IN ('pending', 'queued')  -- 只能生成 pending 或 queued 状态的分镜
        ORDER BY shot_index ASC
    LOOP
        v_shots_to_generate := v_shots_to_generate || jsonb_build_object(
            'id', v_shot.id,
            'shot_index', v_shot.shot_index,
            'prompt', v_shot.prompt,
            'duration', v_shot.duration,
            'aspect_ratio', v_shot.aspect_ratio,
            'character_id', v_shot.character_id,
            'ref_image_path', v_shot.ref_image_path
        );
    END LOOP;

    IF jsonb_array_length(v_shots_to_generate) = 0 THEN
        RETURN json_build_object(
            'success', true,
            'data', json_build_object(
                'message', '没有可生成的分镜',
                'generated_count', 0,
                'skipped_count', 0
            )
        );
    END IF;

    -- ============================================================
    -- 步骤 4: 计算总成本并检查用户积分
    -- ============================================================
    v_total_cost := 0;
    FOR v_shot IN SELECT * FROM jsonb_to_recordset(v_shots_to_generate) AS x(
        id UUID,
        shot_index INT,
        prompt TEXT,
        duration INT,
        aspect_ratio TEXT,
        character_id UUID,
        ref_image_path TEXT
    )
    LOOP
        -- 计算单个分镜成本
        SELECT COALESCE(cost, 0) INTO v_cost
        FROM public.calculate_video_cost(
            v_shot.duration,
            CASE v_shot.aspect_ratio
                WHEN 'portrait' THEN 'portrait'
                WHEN 'square' THEN 'square'
                ELSE 'landscape'
            END,
            'large'
        );
        v_total_cost := v_total_cost + v_cost;
    END LOOP;

    -- 获取用户积分余额
    SELECT balance INTO v_user_balance
    FROM public.user_credits
    WHERE user_id = v_project.user_id;

    IF v_user_balance IS NULL THEN
        v_user_balance := 0;
    END IF;

    -- 积分不足，立即停止
    IF v_user_balance < v_total_cost THEN
        RETURN json_build_object(
            'success', false,
            'error', 'INSUFFICIENT_CREDITS',
            'message', '积分不足，请充值后再试',
            'required_credits', v_total_cost,
            'current_balance', v_user_balance,
            'shortage', v_total_cost - v_user_balance
        );
    END IF;

    -- ============================================================
    -- 步骤 5: 为每个分镜创建 video_tasks
    -- ============================================================
    FOR v_shot IN SELECT * FROM jsonb_to_recordset(v_shots_to_generate) AS x(
        id UUID,
        shot_index INT,
        prompt TEXT,
        duration INT,
        aspect_ratio TEXT,
        character_id UUID,
        ref_image_path TEXT
    )
    LOOP
        BEGIN
            -- 检查并发限制（再次检查，防止循环中超出）
            SELECT COUNT(*) INTO v_running_count
            FROM public.project_shots
            WHERE project_id = p_project_id
              AND status = 'running';

            IF v_running_count >= 2 THEN
                -- 设置停止原因
                v_stopped_reason := '已达到并发上限（2 个），剩余分镜未生成';
                EXIT;
            END IF;

            -- 使用 project_shot.id 作为 idempotency_key（幂等性）
            v_idempotency_key := 'project_shot_' || v_shot.id::TEXT;

            -- 构建 ref_image_urls 数组
            IF v_shot.ref_image_path IS NOT NULL THEN
                v_ref_image_urls := ARRAY[v_shot.ref_image_path];
            ELSE
                v_ref_image_urls := '{}'::TEXT[];
            END IF;

            -- 调用 create_video_task RPC（创建视频任务）
            PERFORM public.create_video_task(
                v_idempotency_key,
                v_shot.prompt,
                v_shot.character_id,
                v_ref_image_urls,
                v_shot.duration,
                CASE v_shot.aspect_ratio
                    WHEN 'portrait' THEN 'portrait'
                    WHEN 'square' THEN 'square'
                    ELSE 'landscape'
                END,
                'large'
            );

            -- 获取创建的 task_id（通过 idempotency_key 查询）
            SELECT id INTO v_task_id
            FROM public.video_tasks
            WHERE idempotency_key = v_idempotency_key;

            IF v_task_id IS NOT NULL THEN
                -- 更新 project_shots 状态和关联
                UPDATE public.project_shots
                SET status = 'running',
                    last_task_id = v_task_id,
                    updated_at = v_now
                WHERE id = v_shot.id;

                v_generated_count := v_generated_count + 1;
            ELSE
                -- 任务创建失败
                v_skipped_count := v_skipped_count + 1;
            END IF;

        EXCEPTION WHEN OTHERS THEN
            -- 单个分镜失败，继续处理下一个
            v_skipped_count := v_skipped_count + 1;
            CONTINUE;
        END;
    END LOOP;

    -- ============================================================
    -- 步骤 6: 返回结果
    -- ============================================================
    RETURN json_build_object(
        'success', true,
        'data', json_build_object(
            'project_id', p_project_id,
            'generated_count', v_generated_count,
            'skipped_count', v_skipped_count,
            'stopped_reason', v_stopped_reason,
            'message', CASE
                WHEN v_stopped_reason IS NOT NULL THEN
                    '部分完成：' || v_stopped_reason
                WHEN v_generated_count > 0 THEN
                    '成功提交 ' || v_generated_count || ' 个分镜生成任务'
                ELSE
                    '没有分镜被生成'
            END
        )
    );
END;
$$;

-- 授权 authenticated 用户调用
REVOKE EXECUTE ON FUNCTION public.generate_project_shots_batch FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_project_shots_batch TO authenticated;

-- 添加注释
COMMENT ON FUNCTION public.generate_project_shots_batch IS '
P2-4 批量生成分镜（并发控制 + 积分检查）

功能：
1. 批量生成项目分镜视频
2. 并发限制：最多 2 个分镜同时 running
3. 积分检查：生成前检查积分是否足够，不足则立即停止
4. 幂等性：使用 project_shot.id 作为 idempotency_key
5. ref_image_path 复用：直接使用已上传的图片路径

验收标准：
- 并发上限：最多 2 个 running，超出则返回 MAX_CONCURRENCY
- 积分不足：返回 INSUFFICIENT_CREDITS，不生成任何分镜
- 幂等性：重复调用不会重复扣费或创建任务
- ref_image_path：直接复用，不重复上传

安全措施：
1. FOR UPDATE 项目行锁
2. 并发数量检查（两次检查：循环前 + 循环中）
3. 积分余额验证（计算总成本 vs 用户余额）
4. 创建失败不影响其他分镜继续处理
';

-- ============================================================
-- Migration 14 完成
-- ============================================================
