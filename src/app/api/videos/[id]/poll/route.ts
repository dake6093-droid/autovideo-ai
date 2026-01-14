import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'
import { queryTask } from '@/lib/yunwu/api'

/**
 * GET /api/videos/[id]/poll
 * 轮询单个视频任务状态（P0-2 第三版：原子化终态推进 RPC）
 *
 * 核心安全措施（修正 3）：
 * 1. 只能查询当前用户的任务
 * 2. 使用 process_video_task_completion RPC 原子化处理终态
 * 3. RPC 内部使用 FOR UPDATE 行锁，防止 webhook + poll 竞态
 * 4. 检查 charged_at/released_at 而不是 status 字符串
 * 5. 幂等性：已是终态直接返回
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createSupabaseServer()
  const supabaseService = createServiceRoleClient()

  try {
    // ============================================================
    // 0. 获取当前用户
    // ============================================================
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'UNAUTHORIZED', message: '请先登录' },
        { status: 401 }
      )
    }

    const { id: taskId } = await params

    // ============================================================
    // 1. 查询任务（验证权限）
    // ============================================================
    const { data: task, error: taskError } = await supabase
      .from('video_tasks')
      .select('*')
      .eq('id', taskId)
      .eq('user_id', user.id)
      .single()

    if (taskError || !task) {
      return NextResponse.json(
        { success: false, error: 'TASK_NOT_FOUND', message: '任务不存在' },
        { status: 404 }
      )
    }

    // ============================================================
    // 2. 快速检查：已是财务终态，直接返回（幂等）
    // ============================================================
    if (task.charged_at || task.released_at) {
      console.log(`[POLL_IDEMPOTENT] Task ${taskId} already in financial final state (charged_at: ${task.charged_at}, released_at: ${task.released_at})`)

      return NextResponse.json({
        success: true,
        data: task,
        message: task.charged_at ? '任务已完成' : '任务已失败',
      })
    }

    // ============================================================
    // 3. 任务没有 yunwu_task_id，无法轮询
    // ============================================================
    if (!task.yunwu_task_id) {
      return NextResponse.json({
        success: true,
        data: task,
        message: '任务正在初始化...',
      })
    }

    // ============================================================
    // 4. 查询云雾 API 获取最新状态
    // ============================================================
    let yunwuStatus
    try {
      yunwuStatus = await queryTask(task.yunwu_task_id)
      console.log(`[POLL] Yunwu task ${task.yunwu_task_id} status:`, yunwuStatus.status)
    } catch (error) {
      console.error('[POLL_ERROR] Query yunwu task error:', error)
      // 云雾 API 查询失败，返回当前状态，不中断
      return NextResponse.json({
        success: true,
        data: task,
        message: '查询状态失败，请稍后重试',
      })
    }

    // ============================================================
    // 5. 云雾任务仍在处理中（running）
    // ============================================================
    if (yunwuStatus.status === 'processing' || yunwuStatus.status === 'pending') {
      // 更新状态为 running
      await supabaseService.rpc('update_video_task_status', {
        p_task_id: taskId,
        p_status: 'running',
        p_yunwu_status: yunwuStatus as any,
      })

      return NextResponse.json({
        success: true,
        data: { ...task, yunwu_status: yunwuStatus },
        message: '视频正在生成中...',
      })
    }

    // ============================================================
    // 6. 云雾任务完成（completed）或失败（failed）
    // ============================================================
    if (yunwuStatus.status === 'completed' || yunwuStatus.status === 'failed') {
      // 调用原子化 RPC 处理终态（P0-2 修正 3 核心）
      const { data: result, error: processError } = await supabaseService.rpc('process_video_task_completion', {
        p_task_id: taskId,
        p_yunwu_status: yunwuStatus.status,  // 'completed' | 'failed'
        p_video_url: yunwuStatus.detail?.video_url || null,
        p_cover_url: yunwuStatus.detail?.cover_url || null,
        p_yunwu_raw: yunwuStatus as any,
      })

      if (processError) {
        console.error('[POLL_ERROR] Process completion error:', processError)
        // 不中断轮询，返回当前状态
        return NextResponse.json({
          success: true,
          data: task,
          message: '处理状态失败，请稍后重试',
        })
      }

      // ============================================================
      // 7. 处理 RPC 返回结果
      // ============================================================
      if (!result?.success) {
        const errorType = result?.error
        if (errorType === 'CAPTURE_FAILED' || errorType === 'RELEASE_FAILED') {
          console.error('[POLL_ERROR] Credit operation failed for task:', taskId)
        }
        // 不中断轮询，返回当前状态
        return NextResponse.json({
          success: true,
          data: task,
          message: '财务操作失败，请稍后重试',
        })
      }

      // 幂等性：already_processed 表示已被 webhook 处理
      if (result.already_processed) {
        console.log(`[POLL_IDEMPOTENT] Task ${taskId} already processed by webhook`)

        // 返回更新后的任务
        const { data: updatedTask } = await supabase
          .from('video_tasks')
          .select('*')
          .eq('id', taskId)
          .single()

        return NextResponse.json({
          success: true,
          data: updatedTask,
          message: updatedTask?.charged_at ? '任务已完成' : '任务已失败',
        })
      }

      // ============================================================
      // 8. 成功处理终态
      // ============================================================
      const data = result.data as { task_id: string; status: string; charged_at?: string; released_at?: string }

      // 返回更新后的任务
      const { data: updatedTask } = await supabase
        .from('video_tasks')
        .select('*')
        .eq('id', taskId)
        .single()

      return NextResponse.json({
        success: true,
        data: updatedTask,
        message: data.status === 'succeeded' ? '视频生成完成，积分已扣减' : '视频生成失败，积分已释放',
      })
    }

    // ============================================================
    // 9. 未知状态
    // ============================================================
    return NextResponse.json({
      success: true,
      data: task,
      message: '未知状态，请稍后重试',
    })
  } catch (error) {
    console.error('[POLL_ERROR] GET video poll API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
