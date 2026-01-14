/**
 * 环境配置检测
 */

export function checkEnvConfig() {
  const errors: string[] = []

  // 检查 Supabase 配置
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    errors.push('缺少 NEXT_PUBLIC_SUPABASE_URL')
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    errors.push('缺少 NEXT_PUBLIC_SUPABASE_ANON_KEY')
  }

  // 检查云雾配置（可选，但用于功能）
  if (!process.env.YUNWU_API_TOKEN) {
    // 仅警告，不阻止启动
  }

  return {
    isConfigured: errors.length === 0,
    errors,
  }
}

export function getEnvErrorMessage(): string | null {
  const { isConfigured, errors } = checkEnvConfig()

  if (isConfigured) return null

  return `环境变量未配置：\n${errors.map(e => `- ${e}`).join('\n')}\n\n请在项目根目录创建 .env 文件并配置以下变量：\nNEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co\nNEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key\n\n参考 .env.example 文件`
}
