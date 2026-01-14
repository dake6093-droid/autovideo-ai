import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'
import path from 'path'

dotenv.config({ path: path.join(process.cwd(), '.env.local') })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

const supabase = createClient(supabaseUrl, supabaseKey)

async function checkAllVideos() {
  console.log('🔍 检查数据库中的所有视频任务...\n')

  const { data, error } = await supabase
    .from('video_tasks')
    .select('id, status, prompt, created_at, user_id')
    .order('created_at', { ascending: false })

  if (error) {
    console.error('❌ 查询失败:', error)
    return
  }

  if (!data || data.length === 0) {
    console.log('📭 数据库中没有视频任务')
    return
  }

  console.log(`📊 找到 ${data.length} 个视频任务:\n`)

  // 按用户分组
  const byUser: Record<string, any[]> = {}
  data.forEach(task => {
    if (!byUser[task.user_id]) {
      byUser[task.user_id] = []
    }
    byUser[task.user_id].push(task)
  })

  const userIds = Object.keys(byUser)
  console.log(`👥 共有 ${userIds.length} 个用户\n`)

  // 显示每个用户的任务数
  userIds.forEach((userId, index) => {
    const tasks = byUser[userId]
    console.log(`${index + 1}. 用户ID: ${userId}`)
    console.log(`   任务数量: ${tasks.length}`)
    console.log(`   最早任务: ${new Date(tasks[tasks.length - 1].created_at).toLocaleString('zh-CN')}`)
    console.log(`   最新任务: ${new Date(tasks[0].created_at).toLocaleString('zh-CN')}\n`)
  })

  // 显示所有任务的摘要
  console.log('📝 所有任务摘要（前10个）:')
  data.slice(0, 10).forEach((task: any, index: number) => {
    console.log(`${index + 1}. [${task.status}] ${task.prompt?.substring(0, 40)}...`)
  })
}

checkAllVideos()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
