import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * PUT /api/characters/reorder
 * 批量更新角色排序（用于拖拽排序）
 */
export async function PUT(request: NextRequest) {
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

    const body = await request.json()
    const { characterIds } = body

    if (!Array.isArray(characterIds)) {
      return NextResponse.json(
        { success: false, error: 'INVALID_INPUT', message: 'characterIds 必须是数组' },
        { status: 400 }
      )
    }

    // 验证所有角色都属于当前用户
    const { data: characters, error: fetchError } = await supabase
      .from('characters')
      .select('id')
      .in('id', characterIds)

    if (fetchError) {
      console.error('Fetch characters error:', fetchError)
      return NextResponse.json(
        { success: false, error: 'FETCH_FAILED', message: '查询角色失败' },
        { status: 500 }
      )
    }

    // 检查是否所有角色都属于当前用户
    const validIds = new Set(characters?.map(c => c.id) || [])
    const invalidIds = characterIds.filter(id => !validIds.has(id))

    if (invalidIds.length > 0) {
      return NextResponse.json(
        { success: false, error: 'FORBIDDEN', message: '部分角色不属于当前用户' },
        { status: 403 }
      )
    }

    // 使用两步更新策略避免唯一约束冲突
    const offset = 10000

    // 第一步：将所有角色移动到临时的大值位置
    for (const characterId of characterIds) {
      await supabaseService
        .from('characters')
        .update({ sort_index: offset })
        .eq('id', characterId)
        .eq('user_id', user.id)
    }

    // 第二步：将角色更新到正确的新位置
    const updatePromises = characterIds.map((characterId: string, index: number) =>
      supabaseService
        .from('characters')
        .update({ sort_index: index })
        .eq('id', characterId)
        .eq('user_id', user.id)
        .eq('sort_index', offset)
    )

    await Promise.all(updatePromises)

    return NextResponse.json({
      success: true,
      message: '角色排序已更新',
    })
  } catch (error) {
    console.error('PUT reorder characters API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
