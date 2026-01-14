// 直接通过Supabase REST API修复积分
const SUPABASE_URL = 'https://exrxvivxslosbworphfr.supabase.co'
const SERVICE_ROLE_KEY = 'ssb_secret_FBjwa_fjRuHZ1sbwXx-1Kg_foJgMw2Z'

async function fixCredits() {
  console.log('=== 修复积分账户 ===\n')

  // 1. 首先查询用户ID
  console.log('1. 查询用户ID...')
  const userResponse = await fetch(`${SUPABASE_URL}/rest/v1/auth.users?email=eq.374990834@qq.com&select=id`, {
    headers: {
      'apikey': SERVICE_ROLE_KEY,
      'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json'
    }
  })

  if (!userResponse.ok) {
    console.error('查询用户失败:', await userResponse.text())
    return
  }

  const users = await userResponse.json()
  if (!users || users.length === 0) {
    console.error('未找到用户 374990834@qq.com')
    return
  }

  const userId = users[0].id
  console.log(`✓ 找到用户ID: ${userId}\n`)

  // 2. 检查是否已有积分账户
  console.log('2. 检查现有积分账户...')
  const accountResponse = await fetch(`${SUPABASE_URL}/rest/v1/credit_accounts?user_id=eq.${userId}&select=*`, {
    headers: {
      'apikey': SERVICE_ROLE_KEY,
      'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json'
    }
  })

  if (!accountResponse.ok) {
    console.error('查询积分账户失败:', await accountResponse.text())
    return
  }

  const accounts = await accountResponse.json()

  if (accounts && accounts.length > 0) {
    console.log('✓ 找到现有积分账户')
    const account = accounts[0]
    console.log(`  当前余额: ${account.balance}`)

    // 更新积分
    console.log('\n3. 更新积分余额...')
    const updateResponse = await fetch(`${SUPABASE_URL}/rest/v1/credit_accounts?id=eq.${account.id}`, {
      method: 'PATCH',
      headers: {
        'apikey': SERVICE_ROLE_KEY,
        'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        balance: account.balance + 10000,
        total_earned: account.total_earned + 10000
      })
    })

    if (!updateResponse.ok) {
      console.error('更新积分失败:', await updateResponse.text())
      return
    }

    console.log('✓ 积分更新成功')
  } else {
    console.log('✓ 未找到积分账户，创建新账户')

    // 创建积分账户
    console.log('\n3. 创建积分账户...')
    const createResponse = await fetch(`${SUPABASE_URL}/rest/v1/credit_accounts`, {
      method: 'POST',
      headers: {
        'apikey': SERVICE_ROLE_KEY,
        'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        user_id: userId,
        balance: 10000,
        reserved: 0,
        total_earned: 10000,
        total_consumed: 0
      })
    })

    if (!createResponse.ok) {
      console.error('创建积分账户失败:', await createResponse.text())
      return
    }

    console.log('✓ 积分账户创建成功')
  }

  // 4. 记录交易
  console.log('\n4. 记录充值交易...')
  const transactionResponse = await fetch(`${SUPABASE_URL}/rest/v1/credit_transactions`, {
    method: 'POST',
    headers: {
      'apikey': SERVICE_ROLE_KEY,
      'Authorization': `Bearer ${SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      user_id: userId,
      idempotency_key: `test_topup_fix_${Date.now()}`,
      type: 'topup',
      amount: 10000,
      balance_after: 10000,
      reserved_after: 0,
      reference_type: 'test_topup',
      reference_id: userId,
      status: 'completed',
      metadata: { reason: '测试账号充值修正' }
    })
  })

  if (!transactionResponse.ok) {
    console.error('记录交易失败:', await transactionResponse.text())
    return
  }

  console.log('✓ 交易记录成功')

  console.log('\n=== 完成！用户 374990834@qq.com 已获得 10000 积分 ===')
}

fixCredits().catch(console.error)
