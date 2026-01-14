import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * GET /api/projects
 * 获取当前用户的项目列表（包含分镜统计）
 */
export async function GET(request: NextRequest) {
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

    // 查询用户的项目列表（关联查询分镜统计）
    const { data: projects, error } = await supabase
      .from('projects')
      .select(`
        id,
        name,
        description,
        created_at,
        updated_at,
        project_shots (
          id,
          status
        )
      `)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Query projects error:', error)
      return NextResponse.json(
        { success: false, error: 'QUERY_FAILED', message: '查询项目失败' },
        { status: 500 }
      )
    }

    // 计算每个项目的统计数据
    const projectsWithStats = (projects || []).map((project: any) => {
      const shots = project.project_shots || []
      const totalShots = shots.length
      const completedShots = shots.filter((s: any) => s.status === 'succeeded').length
      const failedShots = shots.filter((s: any) => s.status === 'failed').length

      // 计算总消耗积分（需要从成功的分镜中累加）
      // 这里先返回0，如果需要可以后续添加cost_credits字段查询

      return {
        id: project.id,
        name: project.name,
        description: project.description,
        total_shots: totalShots,
        completed_shots: completedShots,
        failed_shots: failedShots,
        total_cost_credits: 0, // 如需计算可后续添加
        created_at: project.created_at,
        updated_at: project.updated_at,
      }
    })

    return NextResponse.json({
      success: true,
      data: projectsWithStats,
    })
  } catch (error) {
    console.error('GET projects API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/projects
 * 创建新项目
 */
export async function POST(request: NextRequest) {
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

    // 解析请求体
    const body = await request.json()
    const { name, description, createBlankShot } = body

    // 验证必填字段
    if (!name || name.trim().length === 0) {
      return NextResponse.json(
        { success: false, error: 'INVALID_INPUT', message: '项目名称不能为空' },
        { status: 400 }
      )
    }

    // 创建项目
    const { data: project, error } = await supabase
      .from('projects')
      .insert({
        user_id: user.id,
        name: name.trim(),
        description: description?.trim() || null,
      })
      .select()
      .single()

    if (error) {
      console.error('Create project error:', error)
      return NextResponse.json(
        { success: false, error: 'CREATE_FAILED', message: '创建项目失败' },
        { status: 500 }
      )
    }

    // 如果需要创建空白分镜
    if (createBlankShot) {
      const supabaseService = createServiceRoleClient()

      const { error: shotError } = await supabaseService
        .from('project_shots')
        .insert({
          project_id: project.id,
          user_id: user.id,
          shot_index: 1,
          prompt: '',
          duration: 10,
          aspect_ratio: '16:9',
          status: 'draft',
        })

      if (shotError) {
        console.error('Create blank shot error:', shotError)
        // 不影响项目创建，只记录错误
      }
    }

    return NextResponse.json({
      success: true,
      data: project,
    })
  } catch (error) {
    console.error('POST projects API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
