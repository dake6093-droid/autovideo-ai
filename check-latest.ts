import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'
import path from 'path'

dotenv.config({ path: path.join(process.cwd(), '.env.local') })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

const supabase = createClient(supabaseUrl, supabaseKey)

async function checkLatestTasks() {
  const { data, error } = await supabase
    .from('video_tasks')
    .select('id, status, progress, prompt, created_at, yunwu_task_id')
    .order('created_at', { ascending: false })
    .limit(3)

  if (error) {
    console.error('Error:', error)
    return
  }

  console.log('📊 最新3个视频任务:\n')
  data.forEach((task: any, index: number) => {
    const time = new Date(task.created_at).toLocaleString('zh-CN')
    console.log(`${index + 1}. ${task.prompt?.substring(0, 35)}...`)
    console.log(`   状态: ${task.status}`)
    console.log(`   进度: ${task.progress || 0}%`)
    console.log(`   创建时间: ${time}`)
    console.log(`   云雾任务ID: ${task.yunwu_task_id || '无'}`)
    console.log('')
  })
}

checkLatestTasks()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
