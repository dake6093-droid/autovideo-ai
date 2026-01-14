import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * DELETE /api/videos/:id
 * 删除指定的视频任务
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

    const { id } = await params

    // 先查询任务是否存在，并验证所有权
    const { data: task, error: queryError } = await supabase
      .from('video_tasks')
      .select('*')
      .eq('id', id)
      .single()

    if (queryError || !task) {
      return NextResponse.json(
        { success: false, error: 'NOT_FOUND', message: '视频任务不存在' },
        { status: 404 }
      )
    }

    // 验证是否是任务的所有者
    if (task.user_id !== user.id) {
      return NextResponse.json(
        { success: false, error: 'FORBIDDEN', message: '无权删除此视频任务' },
        { status: 403 }
      )
    }

    // 使用 Service Role 客户端删除（绕过RLS策略）
    const supabaseAdmin = createServiceRoleClient()

    const { error: deleteError } = await supabaseAdmin
      .from('video_tasks')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id) // 双重验证

    if (deleteError) {
      console.error('Delete video task error:', deleteError)
      return NextResponse.json(
        { success: false, error: 'DELETE_FAILED', message: '删除失败' },
        { status: 500 }
      )
    }

    console.log(`[DELETE_SUCCESS] 删除视频成功: ${id} by user ${user.id}`)

    return NextResponse.json({
      success: true,
      message: '删除成功',
    })
  } catch (error) {
    console.error('DELETE video API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
