-- ============================================
-- Supabase 积分充值 SQL 脚本
-- 用法: 在 Supabase Dashboard -> SQL Editor 中执行
-- ============================================

-- 先执行充值（创建流水）
INSERT INTO credit_transactions (
    id,
    user_id,
    idempotency_key,
    type,
    amount,
    balance_after,
    reserved_after,
    status,
    completed_at,
    created_at
)
SELECT
    gen_random_uuid(),
    u.id,
    'topup_' || extract(epoch from now())::bigint,
    'topup',
    100000,  -- 👈 充值金额（积分）
    COALESCE(ca.balance, 0) + 100000,
    COALESCE(ca.reserved, 0),
    'completed',
    now(),
    now()
FROM auth.users u
LEFT JOIN credit_accounts ca ON ca.user_id = u.id
WHERE u.email = '374990834@qq.com';  -- 👈 改成您的邮箱

-- 更新积分账户
INSERT INTO credit_accounts (user_id, balance, reserved, created_at, updated_at)
SELECT
    u.id,
    COALESCE(ca.balance, 0) + 100000,  -- 👈 充值金额（积分）
    COALESCE(ca.reserved, 0),
    now(),
    now()
FROM auth.users u
LEFT JOIN credit_accounts ca ON ca.user_id = u.id
WHERE u.email = '374990834@qq.com'  -- 👈 改成您的邮箱
ON CONFLICT (user_id) DO UPDATE SET
    balance = credit_accounts.balance + 100000,  -- 👈 充值金额（积分）
    updated_at = now();

-- 查看充值结果
SELECT
    u.email,
    ca.balance,
    ca.reserved,
    (ca.balance - ca.reserved) as available
FROM auth.users u
JOIN credit_accounts ca ON ca.user_id = u.id
WHERE u.email = '374990834@qq.com';  -- 👈 改成您的邮箱
