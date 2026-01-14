import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * GET /api/characters/debug
 * 调试端点：查看当前用户的角色数据（包含所有字段）
 */
export async function GET(request: NextRequest) {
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

    // 查询所有角色（包括所有字段）
    const { data: characters, error } = await supabaseService
      .from('characters')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Query characters error:', error)
      return NextResponse.json(
        { success: false, error: 'QUERY_FAILED', message: '查询角色失败' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      user_id: user.id,
      data: characters || [],
    })
  } catch (error) {
    console.error('GET characters debug API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
