#!/usr/bin/env node
/**
 * 积分充值工具
 * 用法: node scripts/add-credits.js <邮箱> <充值金额>
 *
 * 示例:
 *   node scripts/add-credits.js 374990834@qq.com 100000
 *   node scripts/add-credits.js user@example.com 50000
 */

const { createClient } = require('@supabase/supabase-js')
const readline = require('readline')

// 从环境变量读取配置
require('dotenv').config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('❌ 错误: 缺少 Supabase 配置')
  console.error('请确保 .env.local 文件包含 NEXT_PUBLIC_SUPABASE_URL 和 SUPABASE_SERVICE_ROLE_KEY')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
})

async function addCredits(email, amount) {
  console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`)
  console.log(`💰 积分充值工具`)
  console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`)
  console.log(`📮 目标邮箱: ${email}`)
  console.log(`💰 充值金额: ${amount.toLocaleString()} 积分`)
  console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`)

  try {
    // 1. 通过邮箱查找用户
    console.log('🔍 步骤 1/3: 查找用户...')
    const { data: { users }, error: userError } = await supabase.auth.admin.listUsers()

    if (userError) {
      throw new Error(`查找用户失败: ${userError.message}`)
    }

    const targetUser = users.find(u => u.email === email)

    if (!targetUser) {
      throw new Error(`未找到邮箱为 ${email} 的用户`)
    }

    console.log(`✅ 找到用户: ${targetUser.id}`)

    const userId = targetUser.id

    // 2. 查询当前积分
    console.log('\n💳 步骤 2/3: 查询当前积分...')
    const { data: account, error: accountError } = await supabase
      .from('credit_accounts')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle()

    let currentBalance = 0
    let currentReserved = 0

    if (account) {
      currentBalance = account.balance || 0
      currentReserved = account.reserved || 0
      console.log(`✅ 当前余额: ${currentBalance} 积分`)
      console.log(`   冻结金额: ${currentReserved} 积分`)
    } else {
      console.log(`⚠️  用户还没有积分账户，将创建新账户`)
    }

    const newBalance = currentBalance + amount

    // 3. 充值
    console.log('\n💰 步骤 3/3: 执行充值...')

    // 创建充值流水
    const { error: transError } = await supabase
      .from('credit_transactions')
      .insert({
        user_id: userId,
        idempotency_key: `topup_${Date.now()}`,
        type: 'topup',
        amount: amount,
        balance_after: newBalance,
        reserved_after: currentReserved,
        status: 'completed',
        completed_at: new Date().toISOString(),
      })

    if (transError) {
      throw new Error(`创建充值流水失败: ${transError.message}`)
    }

    // 更新积分账户
    const { error: updateError } = await supabase
      .from('credit_accounts')
      .upsert({
        user_id: userId,
        balance: newBalance,
        reserved: currentReserved,
        updated_at: new Date().toISOString(),
      }, {
        onConflict: 'user_id'
      })

    if (updateError) {
      throw new Error(`更新积分账户失败: ${updateError.message}`)
    }

    console.log(`✅ 充值成功!\n`)

    // 显示结果
    console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`)
    console.log(`🎉 充值完成`)
    console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`)
    console.log(`📧 邮箱: ${email}`)
    console.log(`👤 用户ID: ${userId}`)
    console.log(`💰 充值金额: +${amount.toLocaleString()} 积分`)
    console.log(`📊 之前余额: ${currentBalance.toLocaleString()} 积分`)
    console.log(`📊 之后余额: ${newBalance.toLocaleString()} 积分`)
    console.log(`🔒 冻结金额: ${currentReserved.toLocaleString()} 积分`)
    console.log(`✅ 可用余额: ${(newBalance - currentReserved).toLocaleString()} 积分`)
    console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`)

  } catch (error) {
    console.error(`\n❌ 充值失败: ${error.message}\n`)
    process.exit(1)
  }
}

// 从命令行参数获取邮箱和金额
const email = process.argv[2]
const amount = parseInt(process.argv[3])

if (!email || !amount || amount <= 0) {
  console.log('\n用法: node scripts/add-credits.js <邮箱> <充值金额>')
  console.log('\n示例:')
  console.log('  node scripts/add-credits.js 374990834@qq.com 100000')
  console.log('  node scripts/add-credits.js user@example.com 50000')
  console.log('')
  process.exit(1)
}

// 执行充值
addCredits(email, amount)
