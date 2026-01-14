import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { uploadToImageBed } from '@/lib/yunwu/api'

/**
 * POST /api/upload/yunwu
 * 上传文件到云雾图床
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServer()

    // 验证用户登录
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'UNAUTHORIZED', message: '请先登录' },
        { status: 401 }
      )
    }

    // 解析 FormData
    const formData = await request.formData()
    const file = formData.get('file') as File | null

    console.log('[DEBUG API ROUTE] 接收到的文件信息:')
    console.log('[DEBUG API ROUTE] 文件名:', file?.name)
    console.log('[DEBUG API ROUTE] 文件类型:', file?.type)
    console.log('[DEBUG API ROUTE] 文件大小:', file?.size)
    console.log('[DEBUG API ROUTE] File 对象类型:', file?.constructor.name)
    console.log('[DEBUG API ROUTE] File 是否有 stream 方法:', typeof (file as any)?.stream === 'function')

    if (!file) {
      return NextResponse.json(
        { success: false, error: 'NO_FILE', message: '没有提供文件' },
        { status: 400 }
      )
    }

    // 验证文件类型（支持图片和视频）
    const validImageTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp']
    const validVideoTypes = ['video/mp4', 'video/mpeg', 'video/quicktime', 'video/x-msvideo']
    const isValidImage = validImageTypes.includes(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name)
    const isValidVideo = validVideoTypes.includes(file.type) || /\.(mp4|mov|avi)$/i.test(file.name)

    if (!isValidImage && !isValidVideo) {
      return NextResponse.json(
        { success: false, error: 'INVALID_FILE_TYPE', message: '只支持图片（PNG、JPG、WEBP）和视频（MP4、MOV、AVI）文件' },
        { status: 400 }
      )
    }

    // 验证文件大小（图片限制 10MB，视频限制 100MB）
    const isImage = isValidImage
    const MAX_FILE_SIZE = isImage ? 10 * 1024 * 1024 : 100 * 1024 * 1024
    const maxSizeMB = isImage ? 10 : 100
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { success: false, error: 'FILE_TOO_LARGE', message: `文件大小不能超过 ${maxSizeMB}MB，当前文件大小: ${(file.size / 1024 / 1024).toFixed(2)}MB` },
        { status: 400 }
      )
    }

    // 上传到云雾图床
    try {
      const result = await uploadToImageBed({ file })

      return NextResponse.json({
        success: true,
        data: {
          url: result.url,
          filename: file.name,
          size: file.size,
          type: file.type,
        },
      })
    } catch (uploadError: any) {
      console.error('Upload to yunwu image bed error:', uploadError)
      return NextResponse.json(
        {
          success: false,
          error: 'UPLOAD_FAILED',
          message: uploadError.message || '上传文件到云雾图床失败'
        },
        { status: 500 }
      )
    }
  } catch (error) {
    console.error('POST upload/yunwu API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
