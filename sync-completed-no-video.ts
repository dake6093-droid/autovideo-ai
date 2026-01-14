// 手动同步已完成但缺少视频URL的任务
import { createClient } from '@supabase/supabase-js'
import { queryTask } from './src/lib/yunwu/api'
import dotenv from 'dotenv'
import path from 'path'

dotenv.config({ path: path.join(process.cwd(), '.env.local') })

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

async function syncSucceededWithoutVideo() {
  console.log('🔍 查找已完成但缺少视频URL的任务...\n')

  // 查找所有succeeded状态但没有result_video_url的任务
  const { data: tasks, error } = await supabase
    .from('video_tasks')
    .select('id, yunwu_task_id, prompt')
    .eq('status', 'succeeded')
    .is('result_video_url', null)
    .not('yunwu_task_id', 'is', null)

  if (error) {
    console.error('❌ 查询失败:', error)
    return
  }

  if (!tasks || tasks.length === 0) {
    console.log('✅ 没有需要修复的任务')
    return
  }

  console.log(`📊 找到 ${tasks.length} 个需要修复的任务\n`)

  for (const task of tasks) {
    console.log(`🔄 同步任务: ${task.prompt?.substring(0, 40)}...`)
    console.log(`   云雾任务ID: ${task.yunwu_task_id}`)

    try {
      const yunwuStatus = await queryTask(task.yunwu_task_id!)

      console.log(`   云雾状态: ${yunwuStatus.status}`)
      console.log(`   进度: ${yunwuStatus.progress || 0}%`)

      // 获取视频URL（优先使用顶层字段）
      const videoUrl = yunwuStatus.video_url || yunwuStatus.detail?.url || yunwuStatus.detail?.video_url

      if (videoUrl) {
        // 更新数据库
        const { error: updateError } = await supabase
          .from('video_tasks')
          .update({
            result_video_url: videoUrl,
          })
          .eq('id', task.id)

        if (updateError) {
          console.log(`   ❌ 更新失败: ${updateError.message}`)
        } else {
          console.log(`   ✅ 已更新视频URL: ${videoUrl.substring(0, 50)}...`)
        }
      } else {
        console.log(`   ⚠️  云雾API未返回视频URL`)
        console.log(`   响应: ${JSON.stringify(yunwuStatus).substring(0, 200)}...`)
      }
    } catch (err: any) {
      console.log(`   ❌ 同步失败: ${err.message}`)
    }

    console.log('')
  }

  console.log('✅ 同步完成')
}

syncSucceededWithoutVideo()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
