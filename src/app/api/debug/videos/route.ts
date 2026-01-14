import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * GET /api/debug/videos
 * 调试API：查看所有视频任务的详细信息（不需要登录）
 */
export async function GET(request: NextRequest) {
  const supabaseService = createServiceRoleClient()

  try {
    const { data: videos, error } = await supabaseService
      .from('video_tasks')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(10)

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message, details: error },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      count: videos?.length || 0,
      data: videos,
    })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 500 }
    )
  }
}
