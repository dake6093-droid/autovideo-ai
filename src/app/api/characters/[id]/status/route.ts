import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * GET /api/characters/[id]/status
 * 查询角色的处理状态（用于前端轮询）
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

    const { id: characterId } = await params

    // 使用 service_role 客户端查询角色状态
    const supabaseService = createServiceRoleClient()

    const { data: character, error } = await supabaseService
      .from('characters')
      .select('id, status, yunwu_task_id, selected_face_image_url, username, error_message')
      .eq('id', characterId)
      .eq('user_id', user.id) // 确保只能查询自己的角色
      .single()

    if (error) {
      console.error('Query character status error:', error)
      return NextResponse.json(
        { success: false, error: 'QUERY_FAILED', message: '查询角色状态失败' },
        { status: 500 }
      )
    }

    if (!character) {
      return NextResponse.json(
        { success: false, error: 'NOT_FOUND', message: '角色不存在' },
        { status: 404 }
      )
    }

    return NextResponse.json({
      success: true,
      data: {
        id: character.id,
        status: character.status,
        yunwu_task_id: character.yunwu_task_id,
        selected_face_image_url: character.selected_face_image_url,
        username: character.username,
        error_message: character.error_message,
      },
    })
  } catch (error) {
    console.error('GET character status API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
