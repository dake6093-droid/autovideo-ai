import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://exrxvivxslosbworphfr.supabase.co'
const serviceRoleKey = 'ssb_secret_FBjwa_fjRuHZ1sbwXx-1Kg_foJgMw2Z'

const supabase = createClient(supabaseUrl, serviceRoleKey)

async function checkCredits() {
  console.log('=== 查询积分账户信息 ===\n')

  // 1. 查询所有用户
  const { data: users, error: usersError } = await supabase
    .from('users')
    .select('*')

  if (usersError) {
    console.error('查询用户失败:', usersError)
  } else {
    console.log(`用户总数: ${users?.length || 0}`)
    users?.forEach(user => {
      console.log(`- ID: ${user.id}, Email: ${user.email}`)
    })
  }

  console.log('\n')

  // 2. 查询所有积分账户
  const { data: accounts, error: accountsError } = await supabase
    .from('credit_accounts')
    .select('*')

  if (accountsError) {
    console.error('查询积分账户失败:', accountsError)
  } else {
    console.log(`积分账户总数: ${accounts?.length || 0}`)
    accounts?.forEach(account => {
      console.log(`- 用户ID: ${account.user_id}`)
      console.log(`  余额: ${account.balance}, 冻结: ${account.reserved}, 可用: ${account.balance - account.reserved}`)
      console.log(`  累计获得: ${account.total_earned}, 累计消费: ${account.total_consumed}`)
      console.log(`  创建时间: ${account.created_at}`)
      console.log('')
    })
  }

  console.log('\n')

  // 3. 检查不匹配的情况
  if (users && accounts) {
    const userIds = new Set(users.map(u => u.id))
    const accountUserIds = new Set(accounts.map(a => a.user_id))

    const usersWithoutAccounts = users.filter(u => !accountUserIds.has(u.id))
    const accountsWithoutUsers = accounts.filter(a => !userIds.has(a.user_id))

    if (usersWithoutAccounts.length > 0) {
      console.log(`没有积分账户的用户 (${usersWithoutAccounts.length}):`)
      usersWithoutAccounts.forEach(user => {
        console.log(`- ID: ${user.id}, Email: ${user.email}`)
      })
    }

    if (accountsWithoutUsers.length > 0) {
      console.log(`\n没有对应用户的积分账户 (${accountsWithoutUsers.length}):`)
      accountsWithoutUsers.forEach(account => {
        console.log(`- 用户ID: ${account.user_id}, 余额: ${account.balance}`)
      })
    }
  }
}

checkCredits().catch(console.error)
