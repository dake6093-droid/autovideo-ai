import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * POST /api/debug/update-video
 * 调试API：手动更新视频任务的视频URL
 */
export async function POST(request: NextRequest) {
  const supabaseService = createServiceRoleClient()

  try {
    const body = await request.json()
    const { task_id, result_video_url, progress } = body

    if (!task_id) {
      return NextResponse.json(
        { success: false, error: 'MISSING_TASK_ID', message: '缺少 task_id' },
        { status: 400 }
      )
    }

    console.log('[DEBUG] Updating video:', task_id, result_video_url)

    const updateData: any = {}
    if (result_video_url) updateData.result_video_url = result_video_url
    // 注意：progress 字段需要先应用数据库迁移才能更新

    const { data, error } = await supabaseService
      .from('video_tasks')
      .update(updateData)
      .eq('id', task_id)
      .select()
      .single()

    if (error) {
      console.error('Update error:', error)
      return NextResponse.json(
        { success: false, error: error.message, details: error },
        { status: 500 }
      )
    }

    console.log('[DEBUG] Update successful:', data)

    return NextResponse.json({
      success: true,
      message: '视频URL更新成功',
      data,
    })
  } catch (error: any) {
    console.error('Update video API error:', error)
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 500 }
    )
  }
}
