// 手动修复已完成但没有视频URL的任务
import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'
import path from 'path'

dotenv.config({ path: path.join(process.cwd(), '.env.local') })

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

async function fixVideoUrls() {
  console.log('🔧 查找状态为succeeded但没有video_url的任务...\n')

  // 查找所有状态为succeeded但没有result_video_url的任务
  const { data: tasks, error } = await supabase
    .from('video_tasks')
    .select('id, yunwu_task_id, prompt')
    .eq('status', 'succeeded')
    .is('result_video_url', null)
    .not('yunwu_task_id', 'is', null)

  if (error) {
    console.error('查询失败:', error)
    return
  }

  if (!tasks || tasks.length === 0) {
    console.log('✅ 没有需要修复的任务')
    return
  }

  console.log(`📊 找到 ${tasks.length} 个需要修复的任务:\n`)

  tasks.forEach((task, index) => {
    console.log(`${index + 1}. 任务ID: ${task.id}`)
    console.log(`   云雾任务ID: ${task.yunwu_task_id}`)
    console.log(`   提示词: ${task.prompt?.substring(0, 50)}...\n`)
  })

  console.log('\n⚠️  由于云雾API token目前失效，无法自动同步')
  console.log('📝 解决方案：')
  console.log('   1. 更新 .env.local 中的 YUNWU_API_TOKEN')
  console.log('   2. 运行: curl -X POST http://localhost:3000/api/videos/sync-yunwu')
  console.log('   3. 刷新页面查看结果\n')

  console.log('🔗 已知有效的视频URL（可以手动更新数据库）:')
  console.log('   sora-2:6f91f8e0-e3f3-4122-8a8a-e9e53c099425 (波斯猫翻筋斗云)')
  console.log('   这个任务在云雾可能已完成，但token失效无法查询\n')
}

fixVideoUrls()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
