import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'
import { queryTask } from '@/lib/yunwu/api'

/**
 * GET /api/videos/[id]/status
 * 查询单个视频任务的最新状态（轮询云雾 API）
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabaseService = createServiceRoleClient()

  try {
    const { id } = await params

    // 1. 从数据库查询任务
    const { data: task, error: fetchError } = await supabaseService
      .from('video_tasks')
      .select('*')
      .eq('id', id)
      .single()

    if (fetchError || !task) {
      return NextResponse.json(
        { success: false, error: 'TASK_NOT_FOUND', message: '任务不存在' },
        { status: 404 }
      )
    }

    // 2. 如果任务已完成或失败，直接返回数据库中的状态
    if (task.status === 'succeeded' || task.status === 'failed' || task.status === 'canceled') {
      return NextResponse.json({
        success: true,
        data: {
          task_id: task.id,
          yunwu_task_id: task.yunwu_task_id,
          status: task.status,
          progress: task.progress || 100,
          result_video_url: task.result_video_url,
          error_message: task.error_message,
        },
      })
    }

    // 3. 如果没有 yunwu_task_id，返回数据库状态
    if (!task.yunwu_task_id) {
      return NextResponse.json({
        success: true,
        data: {
          task_id: task.id,
          status: task.status,
          progress: task.progress || 0,
          message: '任务尚未提交到云雾',
        },
      })
    }

    // 4. 调用云雾 API 查询最新状态
    try {
      const yunwuStatus = await queryTask(task.yunwu_task_id)

      console.log('[状态查询] 云雾 API 原始响应:', JSON.stringify(yunwuStatus, null, 2))
      console.log('[状态查询] yunwu_task_id:', task.yunwu_task_id)
      console.log('[状态查询] 云雾状态:', yunwuStatus.status)
      console.log('[状态查询] 云雾进度:', yunwuStatus.progress)

      // 映射云雾状态到我们的状态
      const statusMap: Record<string, string> = {
        'pending': 'queued',
        'processing': 'running',
        'in_progress': 'running',  // 云雾返回 in_progress，映射到 running
        'completed': 'succeeded',
        'succeeded': 'succeeded',  // 兼容云雾可能返回 succeeded
        'failed': 'failed',
      }

      let newStatus = statusMap[yunwuStatus.status] || yunwuStatus.status
      console.log('[状态查询] 映射后状态:', newStatus)

      // 二次验证：确保映射后的状态在数据库允许的范围内
      const allowedStatuses = ['queued', 'running', 'succeeded', 'failed', 'canceled']
      if (!allowedStatuses.includes(newStatus)) {
        console.warn('[状态映射] 未知状态:', yunwuStatus.status, '映射为:', newStatus, '默认使用 queued')
        // 如果映射后的状态仍然不在允许范围内，使用 queued 作为默认值
        newStatus = 'queued'
      }

      // 构建更新数据
      const updateData: any = {
        status: newStatus,
      }

      // 获取视频URL（优先使用顶层字段）
      const videoUrl = yunwuStatus.video_url || yunwuStatus.detail?.url || yunwuStatus.detail?.video_url

      // 如果完成了，保存结果和进度
      if (yunwuStatus.status === 'completed') {
        // 更新进度
        if (typeof yunwuStatus.progress === 'number') {
          updateData.progress = yunwuStatus.progress
        }

        // 保存视频URL
        if (videoUrl) {
          updateData.result_video_url = videoUrl
        }

        // 🔥 关键：同步更新 project_shots 表的状态
        // 查找与此任务关联的分镜
        const { data: projectShot } = await supabaseService
          .from('project_shots')
          .select('id')
          .eq('last_task_id', id)
          .single()

        if (projectShot) {
          console.log('[状态同步] 找到关联分镜:', projectShot.id, '更新状态为 succeeded')

          await supabaseService
            .from('project_shots')
            .update({
              status: 'succeeded',
              result_video_url: videoUrl,
            })
            .eq('id', projectShot.id)
        }
      }

      // 如果失败了，也需要同步更新 project_shots
      if (yunwuStatus.status === 'failed') {
        const { data: projectShot } = await supabaseService
          .from('project_shots')
          .select('id')
          .eq('last_task_id', id)
          .single()

        if (projectShot) {
          console.log('[状态同步] 分镜生成失败:', projectShot.id, '更新状态为 failed')

          await supabaseService
            .from('project_shots')
            .update({
              status: 'failed',
              error_message: yunwuStatus.detail?.error_message || '生成失败',
            })
            .eq('id', projectShot.id)
        }
      }

      // 如果进度存在，更新进度
      if (typeof yunwuStatus.progress === 'number') {
        updateData.progress = yunwuStatus.progress
      }

      // 如果失败了，保存错误信息
      if (yunwuStatus.status === 'failed' && yunwuStatus.detail?.error_message) {
        updateData.error_message = yunwuStatus.detail.error_message
      }

      // 更新数据库（忽略字段不存在的错误）
      const { error: updateError } = await supabaseService
        .from('video_tasks')
        .update(updateData)
        .eq('id', id)

      if (updateError && !updateError.message.includes('progress')) {
        console.error('Update task error:', updateError)
      }

      // 返回最新状态
      return NextResponse.json({
        success: true,
        data: {
          task_id: task.id,
          yunwu_task_id: task.yunwu_task_id,
          status: newStatus,
          progress: yunwuStatus.progress || (yunwuStatus.status === 'completed' ? 100 : task.progress || 0),
          result_video_url: videoUrl || task.result_video_url,
          error_message: yunwuStatus.detail?.error_message || task.error_message,
          raw_status: yunwuStatus.status,
        },
      })
    } catch (yunwuError) {
      // 云雾 API 调用失败，返回数据库中的状态
      console.error('[状态查询] 云雾 API 调用失败:', yunwuError)
      console.error('[状态查询] 当前数据库状态:', task.status)
      console.error('[状态查询] 当前数据库进度:', task.progress)

      return NextResponse.json({
        success: true,
        data: {
          task_id: task.id,
          yunwu_task_id: task.yunwu_task_id,
          status: task.status,
          progress: task.progress || 0,
          result_video_url: task.result_video_url,
          error_message: task.error_message,
          warning: '无法获取云雾最新状态，显示缓存状态',
        },
      })
    }
  } catch (error) {
    console.error('GET video status API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
