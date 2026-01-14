import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'

/**
 * DELETE /api/projects/[id]/shots/batch-delete
 * 批量删除分镜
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
    const body = await request.json()
    const { shot_ids } = body

    // 验证输入
    if (!shot_ids || !Array.isArray(shot_ids) || shot_ids.length === 0) {
      return NextResponse.json(
        { success: false, error: 'INVALID_INPUT', message: '请选择要删除的分镜' },
        { status: 400 }
      )
    }

    if (shot_ids.length > 100) {
      return NextResponse.json(
        { success: false, error: 'TOO_MANY_SHOTS', message: '单次最多删除 100 个分镜' },
        { status: 400 }
      )
    }

    // 批量删除分镜
    const { error } = await supabase
      .from('project_shots')
      .delete()
      .eq('project_id', projectId)
      .eq('user_id', user.id)
      .in('id', shot_ids)

    if (error) {
      console.error('Batch delete shots error:', error)
      return NextResponse.json(
        { success: false, error: 'DELETE_FAILED', message: '删除分镜失败' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      data: {
        total: shot_ids.length,
        message: `成功删除 ${shot_ids.length} 个分镜`,
      },
    })
  } catch (error) {
    console.error('DELETE batch shots API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
