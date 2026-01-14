-- ============================================================
-- Migration 018: 修正测试账号积分充值
-- ============================================================
--
-- 为测试用户 374990834@qq.com 充值 10000 积分
-- 修正了之前 migration 017 使用错误表名的问题
--

-- 查找用户 ID 并充值
DO $$
DECLARE
    v_user_id UUID;
    v_credit_id UUID;
    v_new_balance INT;
BEGIN
    -- 查找用户 ID
    SELECT id INTO v_user_id
    FROM auth.users
    WHERE email = '374990834@qq.com';

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION '用户 374990834@qq.com 不存在';
    END IF;

    -- 检查是否已有积分记录（使用正确的表名 credit_accounts）
    SELECT id INTO v_credit_id
    FROM public.credit_accounts
    WHERE user_id = v_user_id;

    IF v_credit_id IS NOT NULL THEN
        -- 更新现有积分余额
        UPDATE public.credit_accounts
        SET
            balance = balance + 10000,
            total_earned = total_earned + 10000,
            updated_at = NOW()
        WHERE id = v_credit_id;

        -- 获取更新后的余额
        SELECT balance INTO v_new_balance
        FROM public.credit_accounts
        WHERE id = v_credit_id;

        -- 记录充值交易（使用正确的表名 credit_transactions）
        INSERT INTO public.credit_transactions (
            user_id,
            idempotency_key,
            type,
            amount,
            balance_after,
            reserved_after,
            reference_type,
            reference_id,
            status,
            metadata,
            created_at,
            completed_at
        ) VALUES (
            v_user_id,
            'test_topup_' || EXTRACT(EPOCH FROM NOW())::TEXT,
            'topup',
            10000,
            v_new_balance,
            (SELECT reserved FROM public.credit_accounts WHERE id = v_credit_id),
            'test_topup',
            v_user_id::TEXT,
            'completed',
            jsonb_build_object('reason', '测试账号充值修正'),
            NOW(),
            NOW()
        );

        RAISE NOTICE '已为用户 % (ID: %) 充值 10000 积分，当前余额: %', '374990834@qq.com', v_user_id, v_new_balance;
    ELSE
        -- 创建新的积分记录
        INSERT INTO public.credit_accounts (
            user_id,
            balance,
            reserved,
            total_earned,
            total_consumed,
            created_at,
            updated_at
        ) VALUES (
            v_user_id,
            10000,
            0,
            10000,
            0,
            NOW(),
            NOW()
        )
        RETURNING id INTO v_credit_id;

        -- 记录充值交易
        INSERT INTO public.credit_transactions (
            user_id,
            idempotency_key,
            type,
            amount,
            balance_after,
            reserved_after,
            reference_type,
            reference_id,
            status,
            metadata,
            created_at,
            completed_at
        ) VALUES (
            v_user_id,
            'test_topup_' || EXTRACT(EPOCH FROM NOW())::TEXT,
            'topup',
            10000,
            10000,
            0,
            'test_topup',
            v_user_id::TEXT,
            'completed',
            jsonb_build_object('reason', '测试账号初始充值修正'),
            NOW(),
            NOW()
        );

        RAISE NOTICE '已为用户 % (ID: %) 创建积分账户并充值 10000 积分', '374990834@qq.com', v_user_id;
    END IF;
END $$;

-- ============================================================
-- Migration 018 完成
-- ============================================================
