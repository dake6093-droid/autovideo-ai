-- ============================================================
-- Migration 017: 为测试账号添加积分
-- ============================================================
--
-- 为测试用户 374990834@qq.com 充值 1000 积分
--

-- 查找用户 ID 并充值
DO $$
DECLARE
    v_user_id UUID;
    v_credit_id UUID;
BEGIN
    -- 查找用户 ID
    SELECT id INTO v_user_id
    FROM auth.users
    WHERE email = '374990834@qq.com';

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION '用户 374990834@qq.com 不存在';
    END IF;

    -- 检查是否已有积分记录
    SELECT id INTO v_credit_id
    FROM public.user_credits
    WHERE user_id = v_user_id;

    IF v_credit_id IS NOT NULL THEN
        -- 更新现有积分余额
        UPDATE public.user_credits
        SET
            balance = balance + 1000,
            updated_at = NOW()
        WHERE id = v_credit_id;

        -- 记录充值交易
        INSERT INTO public.credit_transactions (
            user_id,
            type,
            amount,
            balance_after,
            reference_type,
            reference_id,
            details,
            created_at
        ) VALUES (
            v_user_id,
            'topup',
            1000,
            (SELECT balance FROM public.user_credits WHERE id = v_credit_id),
            'test_topup',
            v_user_id::TEXT,
            jsonb_build_object('reason', '测试账号充值'),
            NOW()
        );
    ELSE
        -- 创建新的积分记录
        INSERT INTO public.user_credits (
            user_id,
            balance,
            reserved,
            available,
            total_earned,
            total_consumed,
            created_at,
            updated_at
        ) VALUES (
            v_user_id,
            1000,
            0,
            1000,
            1000,
            0,
            NOW(),
            NOW()
        )
        RETURNING id INTO v_credit_id;

        -- 记录充值交易
        INSERT INTO public.credit_transactions (
            user_id,
            type,
            amount,
            balance_after,
            reference_type,
            reference_id,
            details,
            created_at
        ) VALUES (
            v_user_id,
            'topup',
            1000,
            1000,
            'test_topup',
            v_user_id::TEXT,
            jsonb_build_object('reason', '测试账号初始充值'),
            NOW()
        );
    END IF;

    RAISE NOTICE '已为用户 % (ID: %) 充值 1000 积分', '374990834@qq.com', v_user_id;
END $$;

-- ============================================================
-- Migration 017 完成
-- ============================================================
