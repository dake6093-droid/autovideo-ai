import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * PATCH /api/characters/:id
 * 更新角色（仅允许更新 selected_face_image_url）
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createSupabaseServer()

    // 获取当前用户
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    const { id } = await params

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'UNAUTHORIZED', message: '请先登录' },
        { status: 401 }
      )
    }

    // 解析请求体
    const body = await request.json()
    const { selected_face_image_url } = body

    // 仅允许更新 selected_face_image_url 字段
    if (!selected_face_image_url) {
      return NextResponse.json(
        { success: false, error: 'INVALID_INPUT', message: '缺少 selected_face_image_url' },
        { status: 400 }
      )
    }

    // 更新角色（RLS 会确保只能更新自己的角色）
    const { data: character, error } = await supabase
      .from('characters')
      .update({ selected_face_image_url })
      .eq('id', id)
      .eq('user_id', user.id)
      .select()
      .single()

    if (error) {
      console.error('Update character error:', error)
      return NextResponse.json(
        { success: false, error: 'UPDATE_FAILED', message: '更新角色失败' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      data: character,
    })
  } catch (error) {
    console.error('PATCH character API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/characters/:id
 * 删除角色
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createSupabaseServer()

    // 获取当前用户
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    const { id } = await params

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'UNAUTHORIZED', message: '请先登录' },
        { status: 401 }
      )
    }

    // 先查询角色是否存在，并验证所有权
    const { data: character, error: queryError } = await supabase
      .from('characters')
      .select('*')
      .eq('id', id)
      .single()

    if (queryError || !character) {
      return NextResponse.json(
        { success: false, error: 'NOT_FOUND', message: '角色不存在' },
        { status: 404 }
      )
    }

    // 验证是否是角色的所有者
    if (character.user_id !== user.id) {
      return NextResponse.json(
        { success: false, error: 'FORBIDDEN', message: '无权删除此角色' },
        { status: 403 }
      )
    }

    // 使用 Service Role 客户端删除（绕过RLS策略）
    const supabaseAdmin = createServiceRoleClient()

    const { error } = await supabaseAdmin
      .from('characters')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id) // 双重验证

    if (error) {
      console.error('Delete character error:', error)
      return NextResponse.json(
        { success: false, error: 'DELETE_FAILED', message: '删除角色失败' },
        { status: 500 }
      )
    }

    console.log(`[DELETE_SUCCESS] 删除角色成功: ${id} by user ${user.id}`)

    return NextResponse.json({
      success: true,
      message: '角色已删除',
    })
  } catch (error) {
    console.error('DELETE character API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
