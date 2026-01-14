import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'
import { queryTask } from '@/lib/yunwu/api'

/**
 * POST /api/videos/sync-yunwu
 * 同步所有云雾任务状态（用于修复数据）
 */
export async function POST(request: NextRequest) {
  const supabaseService = createServiceRoleClient()

  try {
    // 1. 查找所有有 yunwu_task_id 但状态不是 succeeded/failed 的任务
    const { data: tasks, error: fetchError } = await supabaseService
      .from('video_tasks')
      .select('*')
      .not('yunwu_task_id', 'is', null)
      .in('status', ['pending', 'queued', 'running', 'processing'])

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

    console.log(`Found ${tasks.length} tasks to sync`)

    // 2. 同步每个任务的状态
    const results = await Promise.all(
      tasks.map(async (task) => {
        try {
          const yunwuStatus = await queryTask(task.yunwu_task_id!)

          // 映射云雾状态
          const statusMap: Record<string, string> = {
            'pending': 'queued',
            'processing': 'running',
            'completed': 'succeeded',
            'failed': 'failed',
          }

          const newStatus = statusMap[yunwuStatus.status] || yunwuStatus.status

          // 构建更新数据
          const updateData: any = {
            status: newStatus,
            progress: yunwuStatus.progress || (yunwuStatus.status === 'completed' ? 100 : 0),
          }

          // 如果完成了，保存视频URL
          if (yunwuStatus.status === 'completed') {
            // 优先使用顶层的 video_url，其次使用 detail.url，最后使用 detail.video_url
            const videoUrl = yunwuStatus.video_url || yunwuStatus.detail?.url || yunwuStatus.detail?.video_url

            if (videoUrl) {
              updateData.result_video_url = videoUrl
            }
            // 注意：yunwu_cover_url 列不存在，暂不保存缩略图
          }

          // 如果失败了，保存错误信息
          if (yunwuStatus.status === 'failed' && yunwuStatus.detail?.error_message) {
            updateData.error_message = yunwuStatus.detail.error_message
          }

          // 更新数据库
          const { error: updateError } = await supabaseService
            .from('video_tasks')
            .update(updateData)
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
            new_status: newStatus,
            has_video: !!(yunwuStatus.video_url || yunwuStatus.detail?.url || yunwuStatus.detail?.video_url),
            video_url: yunwuStatus.video_url || yunwuStatus.detail?.url || yunwuStatus.detail?.video_url,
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
    const completedWithVideo = results.filter(r => r.success && r.has_video).length

    return NextResponse.json({
      success: true,
      message: `同步完成：${successfulSyncs}/${tasks.length} 个任务已更新，其中 ${completedWithVideo} 个已完成并有视频`,
      data: {
        total_found: tasks.length,
        successfully_synced: successfulSyncs,
        completed_with_video: completedWithVideo,
        details: results,
      },
    })
  } catch (error) {
    console.error('Sync yunwu tasks API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
