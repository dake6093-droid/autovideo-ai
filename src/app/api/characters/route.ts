import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'
import { createCharacter } from '@/lib/yunwu/api'
import { processCharacterCreation } from '@/lib/async-tasks'

/**
 * GET /api/characters
 * 获取当前用户的角色列表
 */
export async function GET(request: NextRequest) {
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

    // 使用 service_role 客户端查询（绕过 RLS）
    const supabaseService = createServiceRoleClient()

    // 查询用户的角色列表（只查询需要的字段）
    const { data: characters, error } = await supabaseService
      .from('characters')
      .select('id, user_id, username, nickname, status, yunwu_task_id, yunwu_face_images, selected_face_image_url, created_at, updated_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      // 显式设置一个大的 limit 以确保返回所有角色（避免 Supabase 默认限制）
      .limit(1000)

    if (error) {
      console.error('Query characters error:', error)
      return NextResponse.json(
        { success: false, error: 'QUERY_FAILED', message: '查询角色失败' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      data: characters || [],
    })
  } catch (error) {
    console.error('GET characters API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/characters
 * 创建新角色
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServer()

    // 获取当前用户 - 添加超时和错误处理
    let user, authError
    try {
      const result = await supabase.auth.getUser()
      user = result.data.user
      authError = result.error
    } catch (fetchError: any) {
      console.error('[API] 获取用户信息失败（网络错误）:', fetchError?.message || fetchError)

      // 如果是连接超时或网络错误
      if (fetchError?.code === 'UND_ERR_CONNECT_TIMEOUT' || fetchError?.message?.includes('timeout')) {
        return NextResponse.json(
          {
            success: false,
            error: 'NETWORK_TIMEOUT',
            message: '连接超时，请检查网络连接后重试'
          },
          { status: 503 }
        )
      }

      return NextResponse.json(
        {
          success: false,
          error: 'NETWORK_ERROR',
          message: '网络错误，请稍后重试'
        },
        { status: 503 }
      )
    }

    if (authError || !user) {
      console.error('[API] 认证失败:', { authError, hasUser: !!user })

      // 提供更详细的错误信息
      let errorMessage = '请先登录'
      if (authError?.message) {
        console.error('[API] Auth error details:', authError.message)
        if (authError.message.includes('Auth session missing')) {
          errorMessage = '登录已过期，请重新登录'
        }
      }

      return NextResponse.json(
        {
          success: false,
          error: 'UNAUTHORIZED',
          message: errorMessage,
          debug: process.env.NODE_ENV === 'development' ? authError?.message : undefined
        },
        { status: 401 }
      )
    }

    console.log('[API] 用户已认证:', user.id, user.email)

    // 解析请求体
    const body = await request.json()
    const { source_type, source_video_url, timestamps, from_task_id } = body

    // 验证 source_type
    if (!['video', 'task'].includes(source_type)) {
      return NextResponse.json(
        { success: false, error: 'INVALID_SOURCE_TYPE', message: '无效的来源类型' },
        { status: 400 }
      )
    }

    // 根据 source_type 验证必填字段
    if (source_type === 'video' && !source_video_url) {
      return NextResponse.json(
        { success: false, error: 'INVALID_INPUT', message: '视频URL不能为空' },
        { status: 400 }
      )
    }

    if (source_type === 'task' && !from_task_id) {
      return NextResponse.json(
        { success: false, error: 'INVALID_INPUT', message: '任务ID不能为空' },
        { status: 400 }
      )
    }

    // 处理 timestamps：支持对象格式 { start: '1,3' } 或纯字符串 '1,3'
    let timestampsValue = '1,3' // 默认值
    if (timestamps) {
      if (typeof timestamps === 'string') {
        timestampsValue = timestamps
      } else if (typeof timestamps === 'object' && timestamps.start) {
        timestampsValue = timestamps.start
      }
    }

    // 调用 create_character RPC（创建初始记录）
    console.log('[API] 调用 create_character RPC:', {
      source_type,
      source_video_url: source_video_url || '',
      timestamps: timestampsValue,
      from_task_id,
    })

    const { data: rpcData, error: rpcError } = await supabase.rpc('create_character', {
      p_source_type: source_type,
      p_source_video_url: source_video_url || '',
      p_timestamps: { start: timestampsValue },
      p_from_task_id: from_task_id,
    })

    console.log('[API] RPC 原始响应:', { rpcError, rpcData, type: typeof rpcData })
    console.log('[API] rpcData 所有字段:', rpcData ? Object.keys(rpcData) : 'rpcData is null/undefined')

    if (rpcError) {
      console.error('[API] Create character RPC error:', rpcError)
      return NextResponse.json(
        { success: false, error: 'CREATE_FAILED', message: rpcError.message },
        { status: 500 }
      )
    }

    console.log('[API] RPC 响应详情:', {
      rpcData,
      rpcDataType: typeof rpcData,
      rpcDataKeys: rpcData ? Object.keys(rpcData) : 'N/A',
      hasData: !!rpcData,
      hasSuccess: !!rpcData?.success,
      hasCharacterId: !!rpcData?.character_id
    })

    // 严格验证返回数据
    if (!rpcData) {
      console.error('[API] RPC 返回数据为空')
      return NextResponse.json(
        { success: false, error: 'RPC_RETURNED_NULL', message: '创建角色失败：数据库返回空值' },
        { status: 500 }
      )
    }

    if (typeof rpcData !== 'object') {
      console.error('[API] RPC 返回数据类型错误:', typeof rpcData)
      return NextResponse.json(
        { success: false, error: 'RPC_INVALID_TYPE', message: '创建角色失败：返回数据格式错误' },
        { status: 500 }
      )
    }

    if (!rpcData.success) {
      return NextResponse.json(
        { success: false, error: rpcData.error || 'CREATE_FAILED', message: rpcData.message || '创建角色失败' },
        { status: 400 }
      )
    }

    // Supabase RPC 直接返回 character_id（不在 data 字段中）
    const characterId = rpcData.character_id
    console.log('[API] 提取的 character_id:', characterId, '类型:', typeof characterId)

    if (!characterId) {
      console.error('[API] character_id 为空！完整 rpcData:', JSON.stringify(rpcData, null, 2))
      return NextResponse.json(
        { success: false, error: 'NO_CHARACTER_ID', message: '未能获取角色ID' },
        { status: 500 }
      )
    }

    // ✅ 异步处理：立即返回任务ID，后台处理云雾API
    console.log('[API] 角色记录已创建，启动后台异步处理云雾API')

    // 启动后台异步任务（不等待）
    processCharacterCreation({
      characterId,
      sourceType: source_type as 'video' | 'task',
      sourceVideoUrl: source_video_url,
      timestamps: timestampsValue,
      fromTaskId: from_task_id,
    }).catch(error => {
      console.error('[API] 后台任务处理失败:', error)
    })

    // 立即返回响应（不等待云雾API完成）
    return NextResponse.json({
      success: true,
      data: {
        character_id: characterId,
        message: '角色创建任务已提交，正在后台处理...',
        status: 'processing',
      },
    })
  } catch (error) {
    console.error('POST characters API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
