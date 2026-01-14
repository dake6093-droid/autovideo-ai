-- ============================================
-- 积分充值 SQL 脚本 - 可复用模板
-- 使用方法：修改下面两个参数，然后复制全部到 Supabase SQL Editor 执行
-- ============================================

-- 👇👇👇 【第1步】修改这里：要充值的邮箱
-- 修改前：'374990834@qq.com'  改成目标用户邮箱
-- 注意：保留单引号
WHERE u.email = '374990834@qq.com';  -- ← 修改这个邮箱

-- 👇👇👇 【第2步】修改这里：充值金额
-- 找到所有的 "100000" 改成您要充值的积分数量
-- 例如：充值50000积分，就把 100000 改成 50000
-- 共有4处需要修改（见下方注释标记）

-- ============================================
-- 【执行脚本】- 复制下面的全部内容
-- ============================================

-- 创建充值流水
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
    100000,  -- 【修改点1】充值金额
    COALESCE(ca.balance, 0) + 100000,  -- 【修改点2】充值金额
    COALESCE(ca.reserved, 0),
    'completed',
    now(),
    now()
FROM auth.users u
LEFT JOIN credit_accounts ca ON ca.user_id = u.id
WHERE u.email = '374990834@qq.com';  -- 【修改点3】目标邮箱

-- 更新积分账户
INSERT INTO credit_accounts (user_id, balance, reserved, created_at, updated_at)
SELECT
    u.id,
    COALESCE(ca.balance, 0) + 100000,  -- 【修改点4】充值金额
    COALESCE(ca.reserved, 0),
    now(),
    now()
FROM auth.users u
LEFT JOIN credit_accounts ca ON ca.user_id = u.id
WHERE u.email = '374990834@qq.com'  -- 【修改点5】目标邮箱
ON CONFLICT (user_id) DO UPDATE SET
    balance = credit_accounts.balance + 100000,  -- 【修改点6】充值金额
    updated_at = now();

-- 查看充值结果
SELECT
    u.email,
    ca.balance,
    ca.reserved,
    (ca.balance - ca.reserved) as available
FROM auth.users u
JOIN credit_accounts ca ON ca.user_id = u.id
WHERE u.email = '374990834@qq.com';  -- 【修改点7】目标邮箱
