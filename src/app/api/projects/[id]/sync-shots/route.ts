import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * POST /api/projects/[id]/sync-shots
 * 同步项目的分镜状态（根据关联的 video_tasks 状态更新 project_shots）
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createSupabaseServer()
    const supabaseService = createServiceRoleClient()

    // 获取当前用户
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'UNAUTHORIZED', message: '请先登录' },
        { status: 401 }
      )
    }

    const { id: projectId } = await params

    // 验证项目所有权
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('id')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single()

    if (projectError || !project) {
      return NextResponse.json(
        { success: false, error: 'NOT_FOUND', message: '项目不存在' },
        { status: 404 }
      )
    }

    // 1. 查询所有有 last_task_id 的分镜
    const { data: shots, error: shotsError } = await supabase
      .from('project_shots')
      .select('id, last_task_id, status')
      .eq('project_id', projectId)
      .not('last_task_id', 'is', null)

    if (shotsError) {
      console.error('Query shots error:', shotsError)
      return NextResponse.json(
        { success: false, error: 'QUERY_FAILED', message: '查询分镜失败' },
        { status: 500 }
      )
    }

    if (!shots || shots.length === 0) {
      return NextResponse.json({
        success: true,
        message: '没有需要同步的分镜',
        updated: 0,
      })
    }

    console.log(`[同步分镜] 找到 ${shots.length} 个有任务ID的分镜`)

    // 2. 查询这些分镜关联的视频任务状态
    const taskIds = shots.map(s => s.last_task_id).filter(Boolean)

    const { data: tasks, error: tasksError } = await supabaseService
      .from('video_tasks')
      .select('id, status, result_video_url')
      .in('id', taskIds)

    if (tasksError) {
      console.error('Query tasks error:', tasksError)
      return NextResponse.json(
        { success: false, error: 'QUERY_FAILED', message: '查询任务失败' },
        { status: 500 }
      )
    }

    if (!tasks) {
      return NextResponse.json({
        success: true,
        message: '没有找到关联任务',
        updated: 0,
      })
    }

    // 3. 创建任务ID到状态的映射
    const taskStatusMap = new Map(
      tasks.map(t => [t.id, { status: t.status, result_video_url: t.result_video_url }])
    )

    // 4. 批量更新分镜状态
    let updatedCount = 0

    for (const shot of shots) {
      if (!shot.last_task_id) continue

      const taskInfo = taskStatusMap.get(shot.last_task_id)

      if (!taskInfo) {
        console.log(`[同步分镜] 分镜 ${shot.id} 的任务 ${shot.last_task_id} 不存在`)
        continue
      }

      // 只有当任务状态是 succeeded 且 分镜状态不是 succeeded 时才更新
      // 或者任务状态是 failed 且 分镜状态不是 failed 时才更新
      const shouldUpdate =
        (taskInfo.status === 'succeeded' && shot.status !== 'succeeded') ||
        (taskInfo.status === 'failed' && shot.status !== 'failed')

      if (shouldUpdate) {
        console.log(`[同步分镜] 更新分镜 ${shot.id}: ${shot.status} -> ${taskInfo.status}`)

        const updateData: any = {
          status: taskInfo.status,
        }

        // 如果有视频URL，也一起更新
        if (taskInfo.result_video_url) {
          updateData.result_video_url = taskInfo.result_video_url
        }

        const { error: updateError } = await supabaseService
          .from('project_shots')
          .update(updateData)
          .eq('id', shot.id)

        if (updateError) {
          console.error(`[同步分镜] 更新分镜 ${shot.id} 失败:`, updateError)
        } else {
          updatedCount++
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: `成功同步 ${updatedCount} 个分镜的状态`,
      updated: updatedCount,
      total: shots.length,
    })
  } catch (error) {
    console.error('POST sync shots API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
