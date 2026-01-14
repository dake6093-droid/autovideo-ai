import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'

// 使用参考项目的上传端点
const UPLOAD_API_URL = 'https://imageproxy.zhongzhuan.chat/api/upload'
const API_TOKEN = process.env.YUNWU_API_TOKEN || ''

/**
 * POST /api/upload/video
 * 上传视频到云雾图床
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

    // 获取表单数据
    const formData = await request.formData()
    const file = formData.get('file') as File

    if (!file) {
      return NextResponse.json(
        { success: false, error: 'NO_FILE', message: '未找到文件' },
        { status: 400 }
      )
    }

    console.log('[上传视频] 开始上传:', {
      fileName: file.name,
      fileSize: (file.size / 1024 / 1024).toFixed(2) + ' MB',
      fileType: file.type,
      uploadUrl: UPLOAD_API_URL,
    })

    // 创建新的 FormData 用于上传
    const uploadFormData = new FormData()
    uploadFormData.append('file', file)

    // 上传到云雾图床（使用参考项目的端点）
    const response = await fetch(UPLOAD_API_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${API_TOKEN}`,
      },
      body: uploadFormData,
    })

    console.log('[上传视频] 响应状态:', response.status)

    if (!response.ok) {
      const errorText = await response.text()
      console.error('[上传视频] 失败:', errorText)
      return NextResponse.json(
        { success: false, error: 'UPLOAD_FAILED', message: `上传失败 (${response.status}): ${errorText}` },
        { status: response.status }
      )
    }

    const data = await response.json()
    console.log('[上传视频] 成功响应:', data)

    // 处理不同的响应格式
    let url = data.url || data.data?.url
    if (!url) {
      console.error('[上传视频] 响应中没有URL:', data)
      return NextResponse.json(
        { success: false, error: 'NO_URL', message: '上传成功但未返回URL' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      data: { url },
      message: '上传成功',
    })
  } catch (error) {
    console.error('[上传视频] 异常:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
