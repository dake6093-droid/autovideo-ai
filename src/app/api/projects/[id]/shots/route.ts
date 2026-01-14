import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'
import { generateIdempotencyKey } from '@/lib/utils'
import { processVideoCreation } from '@/lib/async-tasks'

/**
 * POST /api/projects/[id]/shots
 * 批量创建分镜（导入阶段，不扣积分，不调 AI）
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
    const body = await request.json()
    const { prompts, defaultDuration, defaultAspectRatio, insertAfterShotId, insertBeforeShotId } = body

    // 验证必填字段
    if (!prompts || !Array.isArray(prompts) || prompts.length === 0) {
      return NextResponse.json(
        { success: false, error: 'INVALID_INPUT', message: '提示词列表不能为空' },
        { status: 400 }
      )
    }

    if (prompts.length > 100) {
      return NextResponse.json(
        { success: false, error: 'TOO_MANY_SHOTS', message: '单次最多创建 100 个分镜' },
        { status: 400 }
      )
    }

    // 验证项目所有权
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('id, user_id')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single()

    if (projectError || !project) {
      return NextResponse.json(
        { success: false, error: 'NOT_FOUND', message: '项目不存在' },
        { status: 404 }
      )
    }

    // 确定插入位置
    let insertIndex: number

    if (insertAfterShotId) {
      // 在指定分镜后插入
      const { data: targetShot } = await supabase
        .from('project_shots')
        .select('shot_index')
        .eq('id', insertAfterShotId)
        .eq('project_id', projectId)
        .single()

      if (!targetShot) {
        return NextResponse.json(
          { success: false, error: 'NOT_FOUND', message: '指定的分镜不存在' },
          { status: 404 }
        )
      }
      insertIndex = targetShot.shot_index + 1
    } else if (insertBeforeShotId) {
      // 在指定分镜前插入
      const { data: targetShot } = await supabase
        .from('project_shots')
        .select('shot_index')
        .eq('id', insertBeforeShotId)
        .eq('project_id', projectId)
        .single()

      if (!targetShot) {
        return NextResponse.json(
          { success: false, error: 'NOT_FOUND', message: '指定的分镜不存在' },
          { status: 404 }
        )
      }
      insertIndex = targetShot.shot_index

      // 需要将目标分镜及后续分镜的索引后移
      // 使用两步更新避免唯一约束冲突：
      // 1. 先将所有受影响的分镜索引设为临时负值
      // 2. 再将它们更新到正确的新位置

      const offset = 10000 // 足够大的偏移量
      const { data: shotsToMove } = await supabase
        .from('project_shots')
        .select('id, shot_index')
        .eq('project_id', projectId)
        .gte('shot_index', insertIndex)
        .order('shot_index', { ascending: false })

      if (shotsToMove && shotsToMove.length > 0) {
        // 保存原始索引
        const shotsWithOriginalIndex = shotsToMove.map(shot => ({
          id: shot.id,
          originalIndex: shot.shot_index,
        }))

        // 第一步：将索引设为临时大值（避免冲突）
        for (const shot of shotsToMove) {
          await supabaseService
            .from('project_shots')
            .update({ shot_index: shot.shot_index + offset })
            .eq('id', shot.id)
        }

        // 第二步：更新到正确的新位置
        for (const shot of shotsWithOriginalIndex.reverse()) {
          const newIndex = shot.originalIndex + prompts.length
          await supabaseService
            .from('project_shots')
            .update({ shot_index: newIndex })
            .eq('id', shot.id)
            .eq('shot_index', shot.originalIndex + offset) // 使用临时值定位
        }
      }
    } else {
      // 追加到末尾
      const { data: existingShots } = await supabase
        .from('project_shots')
        .select('shot_index')
        .eq('project_id', projectId)
        .order('shot_index', { ascending: false })
        .limit(1)

      const maxIndex = existingShots?.[0]?.shot_index ?? 0
      insertIndex = maxIndex + 1
    }

    // 批量插入分镜记录（status = 'draft'）
    const shots = prompts.map((prompt: string, index: number) => ({
      project_id: projectId,
      user_id: user.id,
      shot_index: insertIndex + index,
      prompt: prompt.trim(),
      duration: defaultDuration || 10,
      aspect_ratio: defaultAspectRatio || '16:9',
      status: 'draft', // 草稿状态，不计入统计
    }))

    const { data: insertedShots, error: insertError } = await supabaseService
      .from('project_shots')
      .insert(shots)
      .select()

    if (insertError) {
      console.error('Batch insert shots error:', insertError)
      return NextResponse.json(
        { success: false, error: 'INSERT_FAILED', message: '创建分镜失败' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      data: insertedShots,
      message: `成功创建 ${insertedShots.length} 个分镜`,
    })
  } catch (error) {
    console.error('POST shots API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
