import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'
import path from 'path'

dotenv.config({ path: path.join(process.cwd(), '.env.local') })

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

async function checkPersianCatTask() {
  const taskId = '4cdf6ef3-c382-4dff-b66b-03c40359f755'

  const { data, error } = await supabase
    .from('video_tasks')
    .select('*')
    .eq('id', taskId)
    .single()

  if (error) {
    console.error('Error:', error)
    return
  }

  console.log('📊 波斯猫翻筋斗云任务:')
  console.log(`   状态: ${data.status}`)
  console.log(`   云雾任务ID: ${data.yunwu_task_id}`)
  console.log(`   视频URL: ${data.result_video_url || '❌ 仍然为空'}`)
  console.log(`   提示词: ${data.prompt}`)
}

checkPersianCatTask()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
