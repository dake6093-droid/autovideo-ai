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
