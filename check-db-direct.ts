import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'
import path from 'path'

// 加载环境变量
dotenv.config({ path: path.join(process.cwd(), '.env.local') })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

if (!supabaseKey) {
  console.error('❌ SUPABASE_SERVICE_ROLE_KEY not found')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  },
  db: { schema: 'public' },
  global: {
    fetch: (url, options) => {
      return fetch(url, { ...options, signal: AbortSignal.timeout(30000) })
    }
  }
})

async function checkDatabase() {
  console.log('🔍 使用 Service Role Key 查询数据库...\n')

  try {
    // 查询所有视频任务
    const { data: tasks, error } = await supabase
      .from('video_tasks')
      .select('id, status, prompt, created_at, user_id, result_video_url, progress')
      .order('created_at', { ascending: false })
      .limit(50)

    if (error) {
      console.error('❌ 查询失败:', error)
      return
    }

    if (!tasks || tasks.length === 0) {
      console.log('📭 数据库中没有视频任务')
      return
    }

    console.log(`✅ 数据库中有 ${tasks.length} 个视频任务\n`)

    // 按用户分组
    const byUser: Record<string, any[]> = {}
    tasks.forEach(task => {
      if (!byUser[task.user_id]) {
        byUser[task.user_id] = []
      }
      byUser[task.user_id].push(task)
    })

    console.log(`👥 共有 ${Object.keys(byUser).length} 个用户\n`)

    // 显示每个用户的任务统计
    Object.entries(byUser).forEach(([userId, userTasks]) => {
      console.log(`\n👤 用户ID: ${userId}`)
      console.log(`   总任务数: ${userTasks.length}`)

      const statusCount: Record<string, number> = {}
      userTasks.forEach(task => {
        statusCount[task.status] = (statusCount[task.status] || 0) + 1
      })

      console.log(`   状态分布:`)
      Object.entries(statusCount).forEach(([status, count]) => {
        console.log(`     - ${status}: ${count}`)
      })

      console.log(`   最早任务: ${new Date(userTasks[userTasks.length - 1].created_at).toLocaleString('zh-CN')}`)
      console.log(`   最新任务: ${new Date(userTasks[0].created_at).toLocaleString('zh-CN')}`)
    })

    // 显示前10个任务详情
    console.log(`\n\n📝 前10个任务详情:`)
    tasks.slice(0, 10).forEach((task, index) => {
      const date = new Date(task.created_at).toLocaleString('zh-CN')
      const progress = task.progress !== null ? `${task.progress}%` : 'N/A'
      const hasVideo = task.result_video_url ? '✅' : '❌'

      console.log(`\n${index + 1}. [${task.status}] ${progress} ${hasVideo}`)
      console.log(`   提示词: ${task.prompt?.substring(0, 50)}...`)
      console.log(`   用户ID: ${task.user_id}`)
      console.log(`   创建时间: ${date}`)
      if (task.result_video_url) {
        console.log(`   视频: ${task.result_video_url.substring(0, 60)}...`)
      }
    })

  } catch (err) {
    console.error('❌ 错误:', err)
  }
}

checkDatabase()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
