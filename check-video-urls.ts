import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'
import path from 'path'

dotenv.config({ path: path.join(process.cwd(), '.env.local') })

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

async function checkVideoUrls() {
  const { data: tasks, error } = await supabase
    .from('video_tasks')
    .select('id, status, result_video_url, yunwu_task_id, prompt')
    .eq('status', 'succeeded')
    .limit(5)

  if (error) {
    console.error('Error:', error)
    return
  }

  console.log('📊 已完成的任务及其视频URL:\n')
  tasks.forEach((task, index) => {
    console.log(`${index + 1}. 任务ID: ${task.id}`)
    console.log(`   提示词: ${task.prompt?.substring(0, 40)}...`)
    console.log(`   云雾任务ID: ${task.yunwu_task_id}`)
    console.log(`   视频URL: ${task.result_video_url || '❌ 未设置'}\n`)
  })
}

checkVideoUrls()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
