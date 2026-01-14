import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'
import { queryTask } from '@/lib/yunwu/api'

/**
 * POST /api/videos/sync-completed
 * 同步已完成但缺少视频URL的任务（特殊情况处理）
 */
export async function POST(request: NextRequest) {
  const supabaseService = createServiceRoleClient()

  try {
    console.log('[SYNC_COMPLETED] 查找已完成但缺少视频URL的任务...')

    // 查找所有succeeded状态但没有result_video_url的任务
    const { data: tasks, error: fetchError } = await supabaseService
      .from('video_tasks')
      .select('*')
      .eq('status', 'succeeded')
      .is('result_video_url', null)
      .not('yunwu_task_id', 'is', null)
      .limit(10)

    if (fetchError) {
      console.error('Query tasks error:', fetchError)
      return NextResponse.json(
        { success: false, error: 'QUERY_FAILED', message: '查询失败' },
        { status: 500 }
      )
    }

    if (!tasks || tasks.length === 0) {
      return NextResponse.json({
        success: true,
        message: '没有需要同步的任务',
        synced: 0,
      })
    }

    console.log(`[SYNC_COMPLETED] 找到 ${tasks.length} 个需要同步的任务`)

    // 同步每个任务
    const results = await Promise.all(
      tasks.map(async (task) => {
        try {
          const yunwuStatus = await queryTask(task.yunwu_task_id!)

          // 获取视频URL（优先使用顶层字段）
          const videoUrl = yunwuStatus.video_url || yunwuStatus.detail?.url || yunwuStatus.detail?.video_url

          if (videoUrl && yunwuStatus.status === 'completed') {
            // 更新数据库
            const { error: updateError } = await supabaseService
              .from('video_tasks')
              .update({
                result_video_url: videoUrl,
              })
              .eq('id', task.id)

            if (updateError) {
              console.error(`Update task ${task.id} failed:`, updateError)
              return {
                task_id: task.id,
                success: false,
                error: String(updateError),
              }
            }

            return {
              task_id: task.id,
              yunwu_task_id: task.yunwu_task_id,
              success: true,
              video_url: videoUrl,
            }
          } else {
            return {
              task_id: task.id,
              yunwu_task_id: task.yunwu_task_id,
              success: false,
              error: yunwuStatus.status !== 'completed' ? `状态不是completed: ${yunwuStatus.status}` : '未返回视频URL',
            }
          }
        } catch (err) {
          console.error(`Sync task ${task.id} failed:`, err)
          return {
            task_id: task.id,
            success: false,
            error: err instanceof Error ? err.message : String(err),
          }
        }
      })
    )

    const successfulSyncs = results.filter(r => r.success).length

    return NextResponse.json({
      success: true,
      message: `同步完成：${successfulSyncs}/${tasks.length} 个任务已更新`,
      data: {
        total_found: tasks.length,
        successfully_synced: successfulSyncs,
        details: results,
      },
    })
  } catch (error) {
    console.error('Sync completed tasks API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
