import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * PATCH /api/characters/[id]/nickname
 * 更新角色昵称
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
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
    const { nickname } = body

    if (!nickname || typeof nickname !== 'string') {
      return NextResponse.json(
        { success: false, error: 'INVALID_INPUT', message: '昵称不能为空' },
        { status: 400 }
      )
    }

    // 验证昵称长度
    if (nickname.trim().length > 50) {
      return NextResponse.json(
        { success: false, error: 'INVALID_INPUT', message: '昵称不能超过50个字符' },
        { status: 400 }
      )
    }

    // 检查角色是否存在且属于当前用户
    const { data: character, error: fetchError } = await supabase
      .from('characters')
      .select('id')
      .eq('id', id)
      .eq('user_id', user.id)
      .single()

    if (fetchError || !character) {
      return NextResponse.json(
        { success: false, error: 'NOT_FOUND', message: '角色不存在' },
        { status: 404 }
      )
    }

    // 使用 service role 客户端更新昵称（绕过 RLS）
    const supabaseService = createServiceRoleClient()

    const { data: updatedCharacter, error: updateError } = await supabaseService
      .from('characters')
      .update({ nickname: nickname.trim() })
      .eq('id', id)
      .eq('user_id', user.id)  // 确保只能更新自己的角色
      .select()
      .single()

    if (updateError) {
      console.error('[API] 更新昵称失败:', updateError)
      return NextResponse.json(
        { success: false, error: 'UPDATE_FAILED', message: '更新昵称失败' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      data: {
        id: updatedCharacter.id,
        nickname: updatedCharacter.nickname,
      },
    })
  } catch (error) {
    console.error('[API] 更新角色昵称异常:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
