import dotenv from 'dotenv'
import { createClient } from '@supabase/supabase-js'

dotenv.config({ path: '.env.local' })

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
)

const tables = [
  'credit_accounts',
  'credit_transactions', 
  'characters',
  'video_tasks',
  'pricing_rules',
  'projects',
  'project_shots',
  'system_logs',
  'global_counters'
]

console.log('🔍 检查数据库表状态...\n')

for (const table of tables) {
  try {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .limit(1)
    
    if (error) {
      console.log(`❌ ${table}: ${error.message}`)
    } else {
      console.log(`✅ ${table}: 存在`)
    }
  } catch (e) {
    console.log(`⚠️  ${table}: 检查失败`)
  }
}

console.log('\n检查 RPC 函数...')
const { data: functions, error } = await supabase
  .rpc('calculate_video_cost', { p_duration: 10 })

if (error) {
  console.log('❌ RPC 函数未正确配置')
} else {
  console.log('✅ RPC 函数正常')
}

console.log('\n✅ 数据库配置检查完成！')
