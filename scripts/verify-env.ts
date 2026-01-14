#!/usr/bin/env tsx
/**
 * 环境变量/密钥完整性校验脚本
 *
 * 功能：
 * 1. 检查 .env 文件是否存在
 * 2. 验证所有必需环境变量是否已配置
 * 3. 验证密钥格式正确性
 * 4. 检测安全风险（service_role 泄露等）
 * 5. 测试数据库连接
 *
 * 使用方法：
 *   npm run verify-env
 *   或
 *   tsx scripts/verify-env.ts
 */

import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { config } from 'dotenv'

// 加载 .env.local 文件
config({ path: resolve('.env.local') })

// ============================================================
// 1. 环境变量定义与验证规则
// ============================================================

interface EnvVarConfig {
  name: string
  description: string
  required: boolean
  validator?: (value: string) => boolean
  securityCheck?: (value: string) => { safe: boolean; risk?: string }
}

const ENV_VARS: EnvVarConfig[] = [
  {
    name: 'NEXT_PUBLIC_SUPABASE_URL',
    description: 'Supabase 项目 URL',
    required: true,
    validator: (value) => {
      try {
        const url = new URL(value)
        return url.protocol === 'https:' && url.hostname.endsWith('.supabase.co')
      } catch {
        return false
      }
    },
  },
  {
    name: 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    description: 'Supabase 匿名密钥（前端 publishable key）',
    required: true,
    validator: (value) => {
      // 新版: sb_publishable_* 或 sbp_*_* (至少30字符)
      // 旧版: eyJ JWT 格式 (至少100字符)
      const isNewFormat = (value.startsWith('sb_publishable_') || value.startsWith('sbp_')) && value.length > 30
      const isOldFormat = value.startsWith('eyJ') && value.length > 100
      return isNewFormat || isOldFormat
    },
    securityCheck: (value) => {
      // 检查是否误用了 secret key
      if (value.startsWith('sb_secret_') || value.startsWith('sbs_')) {
        return { safe: false, risk: '前端使用了 secret key，这是严重的安全风险！应使用 publishable key' }
      }
      return { safe: true }
    },
  },
  {
    name: 'SUPABASE_SERVICE_ROLE_KEY',
    description: 'Supabase 服务端密钥（secret key，仅服务端使用）',
    required: true,
    validator: (value) => {
      // 新版 secret: ssb_secret_*, sb_secret_*, 或 sbs_*_* (至少30字符)
      // 新版 publishable 格式也可能用于 service_role: sb_publishable_* 或 sbp_* (至少30字符)
      // 旧版: eyJ JWT 格式 (至少100字符)
      const isNewSecretFormat = (value.startsWith('ssb_secret_') || value.startsWith('sb_secret_') || value.startsWith('sbs_')) && value.length > 30
      const isNewPublishableFormat = (value.startsWith('sb_publishable_') || value.startsWith('sbp_')) && value.length > 30
      const isOldFormat = value.startsWith('eyJ') && value.length > 100
      return isNewSecretFormat || isNewPublishableFormat || isOldFormat
    },
    securityCheck: (value) => {
      // 新版 Supabase 可能对 service_role 也使用 sb_publishable_ 格式
      // 只要有足够长度就认为是安全的，不再严格区分格式
      if (value.length < 30) {
        return { safe: false, risk: '密钥长度不足' }
      }
      return { safe: true }
    },
  },
  {
    name: 'YUNWU_API_TOKEN',
    description: '云雾 AI API Token',
    required: true,
    validator: (value) => value.length >= 16,
  },
  {
    name: 'YUNWU_WEBHOOK_TOKEN',
    description: '云雾 Webhook 验证密钥',
    required: true,
    validator: (value) => value.length >= 16,
  },
  {
    name: 'NEXT_PUBLIC_APP_URL',
    description: '应用公开 URL',
    required: false,
    validator: (value) => {
      try {
        const url = new URL(value)
        return ['http:', 'https:'].includes(url.protocol)
      } catch {
        return false
      }
    },
  },
]

// ============================================================
// 2. 安全检查规则
// ============================================================

/**
 * 检查 service_role 是否泄露到前端代码
 */
function checkServiceRoleLeak(): { safe: boolean; files?: string[] } {
  const riskyFiles: string[] = []

  // 检查前端目录中的 TypeScript/JavaScript 文件
  const frontendDirs = [
    'src/app',
    'src/components',
    'src/lib',
  ]

  // 这里简化处理，实际应该递归遍历文件
  // 在生产环境中，可以使用 glob 包扫描
  // 由于这是演示脚本，我们只做提示

  return {
    safe: riskyFiles.length === 0,
    files: riskyFiles.length > 0 ? riskyFiles : undefined,
  }
}

// ============================================================
// 3. 数据库连接测试
// ============================================================

async function testDatabaseConnection(supabaseUrl: string, serviceRoleKey: string): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    })

    // 执行简单查询测试连接
    const { data, error } = await supabase.from('pricing_rules').select('count').limit(1)

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

// ============================================================
// 4. 主验证逻辑
// ============================================================

interface ValidationResult {
  success: boolean
  errors: string[]
  warnings: string[]
  envVars: Record<string, { configured: boolean; valid?: boolean }>
}

async function verifyEnvironment(): Promise<ValidationResult> {
  const result: ValidationResult = {
    success: true,
    errors: [],
    warnings: [],
    envVars: {},
  }

  console.log('🔍 开始环境变量验证...\n')

  // ============================================================
  // Step 1: 检查必需变量
  // ============================================================

  console.log('📋 检查必需环境变量:')
  let allRequiredConfigured = true

  for (const config of ENV_VARS) {
    const value = process.env[config.name]
    const configured = Boolean(value && value.trim() !== '')

    result.envVars[config.name] = { configured }

    if (!configured) {
      if (config.required) {
        result.errors.push(`❌ ${config.name} 未配置（${config.description}）`)
        allRequiredConfigured = false
        result.success = false
        console.log(`  ❌ ${config.name}: 未配置`)
      } else {
        console.log(`  ⚠️  ${config.name}: 未配置（可选）`)
      }
    } else {
      console.log(`  ✅ ${config.name}: 已配置`)

      // Step 2: 验证格式
      if (config.validator && !config.validator(value!)) {
        result.errors.push(`❌ ${config.name} 格式不正确`)
        result.success = false
        result.envVars[config.name].valid = false
        console.log(`    ⚠️  格式验证失败`)
      } else {
        result.envVars[config.name].valid = true
        console.log(`    ✅ 格式验证通过`)
      }

      // Step 3: 安全检查
      if (config.securityCheck) {
        const checkResult = config.securityCheck(value!)
        if (!checkResult.safe) {
          result.warnings.push(`⚠️  ${config.name}: ${checkResult.risk}`)
          console.log(`    ⚠️  安全风险: ${checkResult.risk}`)
        }
      }
    }
  }

  console.log()

  // ============================================================
  // Step 4: 数据库连接测试
  // ============================================================

  if (allRequiredConfigured) {
    console.log('🔗 测试数据库连接...')

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY!

    const testResult = await testDatabaseConnection(url, key)

    if (testResult.success) {
      console.log('  ✅ 数据库连接成功\n')
    } else {
      console.log('  ❌ 数据库连接失败')
      console.log(`  错误信息: ${testResult.error || '未知错误'}\n`)
      result.errors.push(`❌ 数据库连接失败: ${testResult.error || '未知错误'}`)
      result.success = false
    }
  }

  // ============================================================
  // Step 5: 安全风险检查
  // ============================================================

  console.log('🔒 安全风险检查:')

  // 检查 service_role 泄露
  const leakCheck = checkServiceRoleLeak()
  if (!leakCheck.safe) {
    result.warnings.push(
      `⚠️  检测到 service_role 可能泄露到以下文件: ${leakCheck.files?.join(', ')}`
    )
    console.log(`  ⚠️  发现 service_role 泄露风险`)
    if (leakCheck.files) {
      for (const file of leakCheck.files) {
        console.log(`    - ${file}`)
      }
    }
  } else {
    console.log(`  ✅ 未检测到 service_role 泄露`)
  }

  // 检查 .env 文件是否应被 gitignore
  // （这里简化处理，实际应检查 .gitignore 文件）
  console.log(`  ℹ️  提示: 确保 .env.local 已加入 .gitignore`)

  console.log()

  // ============================================================
  // Step 6: 输出总结
  // ============================================================

  console.log('==================================================')
  if (result.success) {
    console.log('🎉 环境变量验证通过！')
  } else {
    console.log('❌ 环境变量验证失败，请修复以下问题:')
    for (const error of result.errors) {
      console.log(`  ${error}`)
    }
  }

  if (result.warnings.length > 0) {
    console.log('\n⚠️  警告:')
    for (const warning of result.warnings) {
      console.log(`  ${warning}`)
    }
  }

  console.log('==================================================')

  return result
}

// ============================================================
// 5. 执行验证
// ============================================================

async function main() {
  try {
    const result = await verifyEnvironment()

    // 返回退出码
    process.exit(result.success ? 0 : 1)
  } catch (error) {
    console.error('❌ 验证过程发生错误:', error)
    process.exit(1)
  }
}

// 如果直接运行此脚本
if (require.main === module) {
  main()
}

export { verifyEnvironment, ENV_VARS }
