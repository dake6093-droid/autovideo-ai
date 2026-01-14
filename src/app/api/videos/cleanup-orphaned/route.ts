import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * POST /api/videos/cleanup-orphaned
 * 清理没有成功提交到云雾的僵尸任务（已扣积分但没有yunwu_task_id）
 * 释放积分并标记为失败
 */
export async function POST(request: NextRequest) {
  const supabaseService = createServiceRoleClient()

  try {
    // 1. 查找所有状态为 queued/running 但没有 yunwu_task_id 的任务
    // 这些是创建失败但已扣积分的僵尸任务
    const { data: orphanedTasks, error: fetchError } = await supabaseService
      .from('video_tasks')
      .select('*')
      .or('status.eq.queued,status.eq.running')
      .is('yunwu_task_id', null)

    if (fetchError) {
      console.error('Query orphaned tasks error:', fetchError)
      return NextResponse.json(
        { success: false, error: 'QUERY_FAILED', message: '查询失败' },
        { status: 500 }
      )
    }

    if (!orphanedTasks || orphanedTasks.length === 0) {
      return NextResponse.json({
        success: true,
        message: '没有发现僵尸任务',
        cleaned: 0,
      })
    }

    console.log(`Found ${orphanedTasks.length} orphaned tasks, cleaning up...`)

    // 2. 为每个僵尸任务释放积分并标记为失败
    const results = await Promise.all(
      orphanedTasks.map(async (task) => {
        try {
          // 释放积分
          const { error: releaseError } = await supabaseService.rpc('release_credits', {
            p_idempotency_key: task.idempotency_key,
            p_cost: task.cost_credits,
            p_reference_type: 'video_task',
            p_reference_id: task.id,
          })

          if (releaseError) {
            console.error(`Release credits failed for task ${task.id}:`, releaseError)
          }

          // 标记为失败
          const { error: updateError } = await supabaseService
            .from('video_tasks')
            .update({
              status: 'failed',
              error_message: '任务创建失败：未能成功提交到云雾API，积分已退还',
              released_at: new Date().toISOString(),
            })
            .eq('id', task.id)

          if (updateError) {
            console.error(`Update task ${task.id} failed:`, updateError)
          }

          return {
            task_id: task.id,
            success: !releaseError && !updateError,
            credits_released: task.cost_credits,
          }
        } catch (err) {
          console.error(`Clean task ${task.id} failed:`, err)
          return {
            task_id: task.id,
            success: false,
            error: String(err),
          }
        }
      })
    )

    const successfulCleanups = results.filter(r => r.success).length

    return NextResponse.json({
      success: true,
      message: `清理完成：成功处理 ${successfulCleanups}/${orphanedTasks.length} 个僵尸任务`,
      data: {
        total_found: orphanedTasks.length,
        successfully_cleaned: successfulCleanups,
        details: results,
      },
    })
  } catch (error) {
    console.error('Cleanup orphaned tasks API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
