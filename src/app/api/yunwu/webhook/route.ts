import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * POST /api/yunwu/webhook
 * 处理云雾 AI 的异步回调（P0-2 第三版：原子化终态推进 RPC）
 *
 * 核心安全措施（修正 3）：
 * 1. 使用 process_video_task_completion RPC 原子化处理终态
 * 2. RPC 内部使用 FOR UPDATE 行锁，防止 webhook + poll 竞态
 * 3. 检查 charged_at/released_at 而不是 status 字符串
 * 4. 幂等性：已是终态直接返回
 */
export async function POST(request: NextRequest) {
  try {
    // ============================================================
    // 0. 验证请求来源（API Token）
    // ============================================================
    const authHeader = request.headers.get('authorization')
    const expectedToken = process.env.YUNWU_WEBHOOK_TOKEN || process.env.YUNWU_API_TOKEN

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { success: false, error: 'UNAUTHORIZED', message: '缺少授权信息' },
        { status: 401 }
      )
    }

    const token = authHeader.substring(7)
    if (token !== expectedToken) {
      return NextResponse.json(
        { success: false, error: 'FORBIDDEN', message: '无效的授权令牌' },
        { status: 403 }
      )
    }

    const supabaseService = createServiceRoleClient()
    const body = await request.json()

    // 云雾回调格式
    const { id, status, detail } = body

    if (!id || !status) {
      return NextResponse.json(
        { success: false, error: 'INVALID_PAYLOAD', message: '缺少必要字段' },
        { status: 400 }
      )
    }

    // ============================================================
    // 1. 查询对应的视频任务
    // ============================================================
    const { data: task, error: taskError } = await supabaseService
      .from('video_tasks')
      .select('*')
      .eq('yunwu_task_id', id)
      .single()

    if (taskError || !task) {
      console.error('[WEBHOOK_ERROR] Task not found for yunwu_task_id:', id)
      return NextResponse.json(
        { success: false, error: 'TASK_NOT_FOUND', message: '任务不存在' },
        { status: 404 }
      )
    }

    // ============================================================
    // 2. 快速检查：已是财务终态，直接返回（幂等）
    // ============================================================
    if (task.charged_at || task.released_at) {
      console.log(`[WEBHOOK_IDEMPOTENT] Task ${task.id} already in financial final state (charged_at: ${task.charged_at}, released_at: ${task.released_at}), skipping`)

      return NextResponse.json({
        success: true,
        message: '任务已处理',
        data: { task_id: task.id, status: task.status, charged_at: task.charged_at, released_at: task.released_at },
      })
    }

    // ============================================================
    // 3. 调用原子化 RPC 处理终态（P0-2 修正 3 核心）
    // ============================================================
    // process_video_task_completion RPC 内部：
    // - FOR UPDATE 行锁（防止 webhook + poll 竞态）
    // - 检查 charged_at/released_at（幂等）
    // - 调用 capture_credits 或 release_credits
    // - 更新财务字段（charged_at/released_at）
    // - 更新任务状态（succeeded/failed）
    const { data: result, error: processError } = await supabaseService.rpc('process_video_task_completion', {
      p_task_id: task.id,
      p_yunwu_status: status,       // 'completed' | 'failed'
      p_video_url: detail?.video_url || null,
      p_cover_url: detail?.cover_url || null,
      p_yunwu_raw: body as any,
    })

    if (processError) {
      console.error('[WEBHOOK_ERROR] Process completion error:', processError)
      return NextResponse.json(
        { success: false, error: 'PROCESS_FAILED', message: '处理任务完成失败', details: processError },
        { status: 500 }
      )
    }

    // ============================================================
    // 4. 处理 RPC 返回结果
    // ============================================================
    if (!result?.success) {
      // RPC 失败
      const errorType = result?.error
      if (errorType === 'TASK_NOT_FOUND') {
        return NextResponse.json(
          { success: false, error: 'TASK_NOT_FOUND', message: '任务不存在' },
          { status: 404 }
        )
      } else if (errorType === 'CAPTURE_FAILED') {
        console.error('[WEBHOOK_ERROR] Capture credits failed for task:', task.id)
        return NextResponse.json(
          { success: false, error: 'CAPTURE_FAILED', message: '扣减积分失败' },
          { status: 500 }
        )
      } else if (errorType === 'RELEASE_FAILED') {
        console.error('[WEBHOOK_ERROR] Release credits failed for task:', task.id)
        return NextResponse.json(
          { success: false, error: 'RELEASE_FAILED', message: '释放积分失败' },
          { status: 500 }
        )
      } else {
        console.error('[WEBHOOK_ERROR] Unknown error:', result)
        return NextResponse.json(
          { success: false, error: errorType || 'UNKNOWN_ERROR', message: '未知错误' },
          { status: 500 }
        )
      }
    }

    // ============================================================
    // 5. 幂等性：already_submitted 表示已是终态
    // ============================================================
    if (result.already_processed) {
      console.log(`[WEBHOOK_IDEMPOTENT] Task ${task.id} already processed by another webhook/poll`)

      return NextResponse.json({
        success: true,
        message: '任务已处理',
        data: result.data,
      })
    }

    // ============================================================
    // 6. 成功处理终态
    // ============================================================
    const data = result.data as { task_id: string; status: string; charged_at?: string; released_at?: string }

    // 记录日志
    if (data.status === 'succeeded' && data.charged_at) {
      await supabaseService.rpc('log_event', {
        p_event_type: 'credits_captured',
        p_task_id: task.id,
        p_user_id: task.user_id,
        p_yunwu_task_id: id,
        p_details: {
          charged_at: data.charged_at,
          video_url: detail?.video_url,
        } as any,
      })

      console.log(`[WEBHOOK_SUCCESS] Task ${task.id} completed and credits captured at ${data.charged_at}`)
    } else if (data.status === 'failed' && data.released_at) {
      await supabaseService.rpc('log_event', {
        p_event_type: 'credits_released',
        p_task_id: task.id,
        p_user_id: task.user_id,
        p_yunwu_task_id: id,
        p_details: {
          released_at: data.released_at,
          reason: 'yunwu_webhook_failed',
        } as any,
      })

      console.log(`[WEBHOOK_SUCCESS] Task ${task.id} failed and credits released at ${data.released_at}`)
    }

    return NextResponse.json({
      success: true,
      message: data.status === 'succeeded' ? '任务完成并已扣减积分' : '任务失败并已释放积分',
      data: data,
    })
  } catch (error) {
    console.error('[WEBHOOK_ERROR] Yunwu webhook API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
