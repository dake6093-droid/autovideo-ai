/**
 * 配置验证脚本
 * 检查 Supabase 和云雾 AI 配置是否正确
 */

import dotenv from 'dotenv'
import { createClient } from '@supabase/supabase-js'

// 加载环境变量
dotenv.config({ path: '.env.local' })

console.log('🔍 开始检查配置...\n')

// 检查环境变量
const checkEnvVars = () => {
  console.log('📋 环境变量检查:')
  const required = [
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'YUNWU_API_TOKEN',
    'YUNWU_WEBHOOK_TOKEN'
  ]

  let allSet = true
  for (const key of required) {
    const value = process.env[key]
    if (value) {
      // 隐藏敏感信息
      const masked = value.length > 10
        ? `${value.substring(0, 10)}...${value.substring(value.length - 4)}`
        : '***'
      console.log(`  ✅ ${key}: ${masked}`)
    } else {
      console.log(`  ❌ ${key}: 未设置`)
      allSet = false
    }
  }
  return allSet
}

// 检查 Supabase 连接
const checkSupabaseConnection = async () => {
  console.log('\n🗄️  Supabase 连接检查:')

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!url || !key) {
    console.log('  ❌ 缺少 Supabase 配置')
    return false
  }

  try {
    const supabase = createClient(url, key)

    // 尝试查询数据库表
    const { data, error } = await supabase
      .from('credit_accounts')
      .select('id')
      .limit(1)

    if (error) {
      if (error.code === '42P01') {
        console.log('  ⚠️  数据库表不存在，需要执行 migration')
        console.log('  💡 请在 Supabase Dashboard 中执行 supabase/migrations/ 目录下的 SQL 文件')
        return false
      } else {
        console.log(`  ❌ 连接错误: ${error.message}`)
        return false
      }
    }

    console.log('  ✅ Supabase 连接成功')
    console.log('  ✅ 数据库表已创建')
    return true
  } catch (error) {
    console.log(`  ❌ 连接失败: ${error.message}`)
    return false
  }
}

// 检查云雾 AI 配置
const checkYunwuAI = async () => {
  console.log('\n🤖 云雾 AI 配置检查:')

  const token = process.env.YUNWU_API_TOKEN
  if (!token) {
    console.log('  ❌ 未配置 YUNWU_API_TOKEN')
    return false
  }

  try {
    // 尝试调用云雾 API
    const response = await fetch('https://yunwu.ai/v1/video/query?id=test', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    })

    if (response.status === 401) {
      console.log('  ❌ API Token 无效')
      return false
    }

    console.log('  ✅ API Token 配置正确')
    return true
  } catch (error) {
    console.log(`  ⚠️  无法验证（可能是网络问题）: ${error.message}`)
    return true // 网络问题不算配置错误
  }
}

// 主函数
const main = async () => {
  try {
    const envOk = checkEnvVars()
    const supabaseOk = await checkSupabaseConnection()
    const yunwuOk = await checkYunwuAI()

    console.log('\n' + '='.repeat(50))
    console.log('📊 配置检查总结:')
    console.log('='.repeat(50))
    console.log(`环境变量: ${envOk ? '✅ 通过' : '❌ 失败'}`)
    console.log(`Supabase:  ${supabaseOk ? '✅ 通过' : '❌ 失败'}`)
    console.log(`云雾 AI:   ${yunwuOk ? '✅ 通过' : '❌ 失败'}`)
    console.log('='.repeat(50))

    if (envOk && supabaseOk && yunwuOk) {
      console.log('\n🎉 配置检查全部通过！可以启动开发服务器了：')
      console.log('   npm run dev')
    } else {
      console.log('\n⚠️  配置检查未完全通过，请根据上述提示进行修复')
    }
  } catch (error) {
    console.error('\n❌ 检查过程出错:', error)
  }
}

main()
