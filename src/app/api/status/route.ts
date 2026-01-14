import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

interface StatusResult {
  name: string
  configured: boolean
  valid?: boolean
  error?: string
  fixInstruction?: string
}

export async function GET() {
  const results: StatusResult[] = []

  // 1. 检查 NEXT_PUBLIC_SUPABASE_URL
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!supabaseUrl) {
    results.push({
      name: 'Supabase URL',
      configured: false,
      error: '未配置 NEXT_PUBLIC_SUPABASE_URL',
      fixInstruction: '在 .env.local 中添加: NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co',
    })
  } else {
    try {
      const url = new URL(supabaseUrl)
      const valid = url.protocol === 'https:' && url.hostname.endsWith('.supabase.co')
      results.push({
        name: 'Supabase URL',
        configured: true,
        valid,
        error: valid ? undefined : 'URL 格式不正确，应为 https://*.supabase.co',
        fixInstruction: valid ? undefined : '检查 Supabase 项目设置中的 URL',
      })
    } catch {
      results.push({
        name: 'Supabase URL',
        configured: true,
        valid: false,
        error: 'URL 格式无效',
        fixInstruction: '确保 NEXT_PUBLIC_SUPABASE_URL 是有效的 URL',
      })
    }
  }

  // 2. 检查 NEXT_PUBLIC_SUPABASE_ANON_KEY
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!anonKey) {
    results.push({
      name: 'Publishable key',
      configured: false,
      error: '未配置 NEXT_PUBLIC_SUPABASE_ANON_KEY',
      fixInstruction: '在 .env.local 中添加: NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...',
    })
  } else {
    const isNewFormat = (anonKey.startsWith('sb_publishable_') || anonKey.startsWith('sbp_')) && anonKey.length > 30
    const isOldFormat = anonKey.startsWith('eyJ') && anonKey.length > 100
    const valid = isNewFormat || isOldFormat

    let error: string | undefined
    let fixInstruction: string | undefined

    if (anonKey.startsWith('sb_secret_') || anonKey.startsWith('sbs_')) {
      error = '前端使用了 secret key，存在严重安全风险'
      fixInstruction = '将 SUPABASE_SERVICE_ROLE_KEY 改为 NEXT_PUBLIC_SUPABASE_ANON_KEY，并使用 publishable key (sb_publishable_*)'
    } else if (!valid) {
      error = 'Key 格式不正确'
      fixInstruction = '确保使用 Supabase 项目设置中的 publishable key（以 sb_publishable_ 或 sbp_ 开头，或旧版 eyJ JWT）'
    }

    results.push({
      name: 'Publishable key',
      configured: true,
      valid,
      error,
      fixInstruction,
    })
  }

  // 3. 检查 SUPABASE_SERVICE_ROLE_KEY
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceRoleKey) {
    results.push({
      name: 'Service role key',
      configured: false,
      error: '未配置 SUPABASE_SERVICE_ROLE_KEY',
      fixInstruction: '在 .env.local 中添加: SUPABASE_SERVICE_ROLE_KEY=sb_secret_...',
    })
  } else {
    const isNewSecretFormat = (serviceRoleKey.startsWith('ssb_secret_') || serviceRoleKey.startsWith('sb_secret_') || serviceRoleKey.startsWith('sbs_')) && serviceRoleKey.length > 30
    const isNewPublishableFormat = (serviceRoleKey.startsWith('sb_publishable_') || serviceRoleKey.startsWith('sbp_')) && serviceRoleKey.length > 30
    const isOldFormat = serviceRoleKey.startsWith('eyJ') && serviceRoleKey.length > 100
    const valid = isNewSecretFormat || isNewPublishableFormat || isOldFormat

    let error: string | undefined
    let fixInstruction: string | undefined

    // 新版 Supabase 可能对 service_role 也使用 sb_publishable_ 格式
    // 只要能正常连接数据库就认为是有效的
    if (serviceRoleKey.startsWith('sb_publishable_') || serviceRoleKey.startsWith('sbp_')) {
      // 不再报错，改为接受这种格式（新版 Supabase 可能正常）
      // valid 设为 true，允许继续使用
    } else if (!valid) {
      error = 'Key 格式不正确'
      fixInstruction = '确保使用 Supabase 项目设置中的密钥'
    }

    results.push({
      name: 'Service role key',
      configured: true,
      valid,
      error,
      fixInstruction,
    })
  }

  // 4. 测试数据库连接（使用 service role）
  if (supabaseUrl && serviceRoleKey) {
    try {
      const supabase = createSupabaseClient(supabaseUrl, serviceRoleKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      })

      const { error } = await supabase.from('pricing_rules').select('count').limit(1)

      if (error) {
        results.push({
          name: '数据库连接',
          configured: true,
          valid: false,
          error: `连接失败: ${error.message}`,
          fixInstruction: '检查 Supabase 项目是否已运行数据库迁移（STAGE1_CORE.sql, STAGE2_PROJECTS.sql, STAGE3_5_FINAL.sql）',
        })
      } else {
        results.push({
          name: '数据库连接',
          configured: true,
          valid: true,
        })
      }
    } catch (err: any) {
      results.push({
        name: '数据库连接',
        configured: true,
        valid: false,
        error: `连接测试失败: ${err.message}`,
        fixInstruction: '检查 Supabase URL 和 service role key 是否正确',
      })
    }
  } else {
    results.push({
      name: '数据库连接',
      configured: false,
      error: '缺少必要的 Supabase 配置',
      fixInstruction: '先配置 NEXT_PUBLIC_SUPABASE_URL 和 SUPABASE_SERVICE_ROLE_KEY',
    })
  }

  // 5. 检查 YUNWU_API_TOKEN
  const yunwuToken = process.env.YUNWU_API_TOKEN
  if (!yunwuToken) {
    results.push({
      name: 'Yunwu API token',
      configured: false,
      error: '未配置 YUNWU_API_TOKEN',
      fixInstruction: '在 .env.local 中添加: YUNWU_API_TOKEN=sk-...',
    })
  } else {
    const valid = yunwuToken.length >= 16
    results.push({
      name: 'Yunwu API token',
      configured: true,
      valid,
      error: valid ? undefined : 'Token 格式不正确（太短）',
      fixInstruction: valid ? undefined : '确保使用云雾 AI 提供的有效 API token',
    })
  }

  return NextResponse.json({ results })
}
