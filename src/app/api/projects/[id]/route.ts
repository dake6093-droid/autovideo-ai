import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'

/**
 * GET /api/projects/[id]
 * 获取项目详情（包含分镜列表）
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createSupabaseServer()

    // 获取当前用户
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'UNAUTHORIZED', message: '请先登录' },
        { status: 401 }
      )
    }

    const { id: projectId } = await params

    // 查询项目详情
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single()

    if (projectError || !project) {
      return NextResponse.json(
        { success: false, error: 'NOT_FOUND', message: '项目不存在' },
        { status: 404 }
      )
    }

    // 查询项目的分镜列表（按 shot_index 排序）
    const { data: shots, error: shotsError } = await supabase
      .from('project_shots')
      .select('*')
      .eq('project_id', projectId)
      .order('shot_index', { ascending: true })

    if (shotsError) {
      console.error('Query shots error:', shotsError)
    }

    // 🔥 动态计算项目的统计数据
    const shotsList = shots || []
    const totalShots = shotsList.length
    const completedShots = shotsList.filter((s: any) => s.status === 'succeeded').length
    const failedShots = shotsList.filter((s: any) => s.status === 'failed').length

    // 构建增强的项目对象（包含实时统计数据）
    const enhancedProject = {
      ...project,
      total_shots: totalShots,
      completed_shots: completedShots,
      failed_shots: failedShots,
    }

    return NextResponse.json({
      success: true,
      data: {
        project: enhancedProject,
        shots: shotsList,
      },
    })
  } catch (error) {
    console.error('GET project detail API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}

/**
 * PATCH /api/projects/[id]
 * 更新项目信息
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createSupabaseServer()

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
    const { name, description } = body

    // 构建更新对象
    const updateData: any = {}
    if (name !== undefined) updateData.name = name.trim()
    if (description !== undefined) updateData.description = description?.trim() || null

    // 更新项目
    const { data: project, error } = await supabase
      .from('projects')
      .update(updateData)
      .eq('id', projectId)
      .eq('user_id', user.id)
      .select()
      .single()

    if (error || !project) {
      return NextResponse.json(
        { success: false, error: 'UPDATE_FAILED', message: '更新项目失败' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      data: project,
    })
  } catch (error) {
    console.error('PATCH project API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/projects/[id]
 * 删除项目（级联删除所有分镜）
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createSupabaseServer()

    // 获取当前用户
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'UNAUTHORIZED', message: '请先登录' },
        { status: 401 }
      )
    }

    const { id: projectId } = await params

    // 删除项目（分镜会通过 ON DELETE CASCADE 自动删除）
    const { error } = await supabase
      .from('projects')
      .delete()
      .eq('id', projectId)
      .eq('user_id', user.id)

    if (error) {
      console.error('Delete project error:', error)
      return NextResponse.json(
        { success: false, error: 'DELETE_FAILED', message: '删除项目失败' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      message: '项目已删除',
    })
  } catch (error) {
    console.error('DELETE project API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
