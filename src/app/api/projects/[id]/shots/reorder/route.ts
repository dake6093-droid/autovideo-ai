import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * PUT /api/projects/[id]/shots/reorder
 * 批量更新分镜排序
 */
export async function PUT(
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
    const { shotIds } = body

    // 验证必填字段
    if (!shotIds || !Array.isArray(shotIds) || shotIds.length === 0) {
      return NextResponse.json(
        { success: false, error: 'INVALID_INPUT', message: '分镜ID列表不能为空' },
        { status: 400 }
      )
    }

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

    // 验证所有分镜都属于该项目
    const { data: shots, error: shotsError } = await supabase
      .from('project_shots')
      .select('id')
      .eq('project_id', projectId)
      .in('id', shotIds)

    if (shotsError || !shots || shots.length !== shotIds.length) {
      return NextResponse.json(
        { success: false, error: 'INVALID_SHOTS', message: '部分分镜不属于该项目' },
        { status: 400 }
      )
    }

    // 批量更新 shot_index
    // 使用两步更新避免唯一约束冲突
    const offset = 10000

    // 第一步：将所有分镜索引设为临时大值
    for (const shotId of shotIds) {
      await supabaseService
        .from('project_shots')
        .update({ shot_index: offset })
        .eq('id', shotId)
    }

    // 第二步：按新顺序更新索引
    const updatePromises = shotIds.map((shotId: string, index: number) =>
      supabaseService
        .from('project_shots')
        .update({ shot_index: index })
        .eq('id', shotId)
        .eq('shot_index', offset) // 使用临时值定位
    )

    await Promise.all(updatePromises)

    return NextResponse.json({
      success: true,
      message: '分镜排序已更新',
    })
  } catch (error) {
    console.error('PUT reorder shots API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
