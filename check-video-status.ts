import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'
import path from 'path'

// 加载环境变量
dotenv.config({ path: path.join(process.cwd(), '.env.local') })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
})

async function checkVideoStatus() {
  console.log('🔍 检查视频任务状态...\n')

  // 1. 查询所有视频任务
  const { data: tasks, error } = await supabase
    .from('video_tasks')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(10)

  if (error) {
    console.error('❌ 查询失败:', error)
    return
  }

  if (!tasks || tasks.length === 0) {
    console.log('📭 没有找到视频任务')
    return
  }

  console.log(`📊 找到 ${tasks.length} 个最近的视频任务:\n`)

  tasks.forEach((task, index) => {
    console.log(`${index + 1}. 任务ID: ${task.id}`)
    console.log(`   云雾任务ID: ${task.yunwu_task_id || '无'}`)
    console.log(`   状态: ${task.status}`)
    console.log(`   进度: ${task.progress || 0}%`)
    console.log(`   提示词: ${task.prompt?.substring(0, 50)}...`)
    console.log(`   创建时间: ${task.created_at}`)
    console.log(`   视频URL: ${task.result_video_url || '未完成'}`)
    console.log(`   错误信息: ${task.error_message || '无'}\n`)
  })

  // 2. 检查project_shots中的last_task_id关联
  const { data: shots, error: shotsError } = await supabase
    .from('project_shots')
    .select('*')
    .not('last_task_id', 'is', null)
    .order('created_at', { ascending: false })
    .limit(10)

  if (shotsError) {
    console.error('❌ 查询分镜失败:', shotsError)
    return
  }

  console.log('\n🎬 关联的分镜信息:\n')

  shots.forEach((shot, index) => {
    console.log(`${index + 1}. 分镜ID: ${shot.id}`)
    console.log(`   任务ID: ${shot.last_task_id}`)
    console.log(`   状态: ${shot.status}`)
    console.log(`   提示词: ${shot.prompt?.substring(0, 50)}...`)
    console.log('')
  })
}

checkVideoStatus()
  .then(() => {
    console.log('✅ 检查完成')
    process.exit(0)
  })
  .catch((err) => {
    console.error('❌ 错误:', err)
    process.exit(1)
  })
