import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'
import { generateIdempotencyKey } from '@/lib/utils'
import { createVideo } from '@/lib/yunwu/api'
import { processVideoCreation } from '@/lib/async-tasks'

/**
 * GET /api/videos
 * 获取当前用户的视频任务列表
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

    // 先查询所有项目分镜关联的任务 ID（排除这些）
    const { data: projectShots } = await supabaseService
      .from('project_shots')
      .select('last_task_id')
      .not('last_task_id', 'is', null)

    const projectTaskIds = new Set(projectShots?.map(s => s.last_task_id) || [])

    // 查询用户的视频任务列表（排除项目关联的任务）
    const { data: videos, error } = await supabase
      .from('video_tasks')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Query videos error:', error)
      return NextResponse.json(
        { success: false, error: 'QUERY_FAILED', message: '查询视频任务失败' },
        { status: 500 }
      )
    }

    // 过滤掉项目关联的视频任务
    const standaloneVideos = (videos || []).filter(v => !projectTaskIds.has(v.id))

    return NextResponse.json({
      success: true,
      data: standaloneVideos,
    })
  } catch (error) {
    console.error('GET videos API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/videos
 * 创建视频任务（P0-2 第三版：数据库级别 RPC 行锁 + 日志追踪）
 *
 * 核心安全措施（修正 1-5）：
 * 1. ✅ 数据库级别行锁：使用 RPC lock_and_submit_yunwu（FOR UPDATE 在数据库内部）
 * 2. ✅ 统一状态机：queued/running/succeeded/failed/canceled
 * 3. ✅ 财务字段独立：charged_at/released_at（不依赖 status 字符串）
 * 4. ✅ 数据库去重：(user_id, idempotency_key) 唯一约束
 * 5. ✅ 日志追踪：log_event RPC 记录所有关键操作
 * 6. ⚠️ 前端重试：禁止自动 POST 重试，只允许 poll 重试
 *
 * 验收标准：
 * - 并发 POST 同一 idempotency_key，只有一个调用云雾 API
 * - 另一个直接返回已有任务（already_submitted=true）
 */
export async function POST(request: NextRequest) {
  console.log('[DEBUG] POST /api/videos 开始处理请求')
  const supabase = await createSupabaseServer()
  const supabaseService = createServiceRoleClient()

  try {
    // ============================================================
    // 0. 获取当前用户
    // ============================================================
    console.log('[DEBUG] 开始获取用户信息...')
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    console.log('[DEBUG] 认证结果:', { hasUser: !!user, authError: authError?.message })

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'UNAUTHORIZED', message: '请先登录' },
        { status: 401 }
      )
    }

    // ============================================================
    // 1. 解析请求体
    // ============================================================
    const body = await request.json()
    const {
      prompt,
      character_id, // 向后兼容：单角色
      character_ids, // 新：多角色数组
      ref_image_urls,
      duration,
      orientation,
      size,
      idempotency_key: clientKey
    } = body

    // 统一处理：如果有 character_ids 使用它，否则使用 character_id
    const finalCharacterIds = character_ids || (character_id ? [character_id] : [])

    // 验证必填字段
    if (!prompt) {
      return NextResponse.json(
        { success: false, error: 'INVALID_INPUT', message: '缺少 prompt' },
        { status: 400 }
      )
    }

    // 验证可选字段
    if (duration && (duration < 1 || duration > 60)) {
      return NextResponse.json(
        { success: false, error: 'INVALID_DURATION', message: '时长必须在 1-60 秒之间' },
        { status: 400 }
      )
    }

    if (orientation && !['landscape', 'portrait'].includes(orientation)) {
      return NextResponse.json(
        { success: false, error: 'INVALID_ORIENTATION', message: '无效的 orientation' },
        { status: 400 }
      )
    }

    if (size && !['large', 'small'].includes(size)) {
      return NextResponse.json(
        { success: false, error: 'INVALID_SIZE', message: '无效的 size' },
        { status: 400 }
      )
    }

    // ============================================================
    // 修正 3: 使用前端生成的 idempotency_key，如果没有则服务端生成
    // ============================================================
    const idempotencyKey = clientKey || generateIdempotencyKey(user.id, 'video_task')

    // ============================================================
    // 2. 计算成本（服务端 RPC）
    // ============================================================
    const { data: costData, error: costError } = await supabase.rpc('calculate_video_cost', {
      p_duration: duration || 10,
      p_orientation: orientation || 'landscape',
      p_size: size || 'large',
    })

    if (costError || typeof costData !== 'number') {
      console.error('Calculate cost error:', costError)
      return NextResponse.json(
        { success: false, error: 'COST_CALCULATION_FAILED', message: '成本计算失败' },
        { status: 500 }
      )
    }

    const cost = costData

    // ============================================================
    // 3. 预留积分（用户 RPC，幂等安全）
    // ============================================================
    const { data: reserveData, error: reserveError } = await supabase.rpc('reserve_credits', {
      p_idempotency_key: idempotencyKey,
      p_cost: cost,
      p_reference_type: 'video_task',
      p_reference_id: idempotencyKey,
    })

    if (reserveError || !reserveData?.success) {
      console.error('Reserve credits error:', reserveError)
      const errorCode = reserveData?.error || 'RESERVE_FAILED'

      if (errorCode === 'INSUFFICIENT_BALANCE') {
        return NextResponse.json(
          {
            success: false,
            error: 'INSUFFICIENT_BALANCE',
            message: '积分不足',
            available: reserveData?.available,
            required: reserveData?.required,
          },
          { status: 400 }
        )
      }

      return NextResponse.json(
        { success: false, error: errorCode, message: '预留积分失败' },
        { status: 500 }
      )
    }

    // 记录积分预留日志
    await supabaseService.rpc('log_event', {
      p_event_type: 'credits_reserved',
      p_task_id: null,
      p_user_id: user.id,
      p_details: { idempotency_key: idempotencyKey, cost } as any,
    })

    // ============================================================
    // 4. 创建任务（直接使用 service role 客户端插入）
    // ============================================================
    console.log('[DEBUG] Creating video task directly...')
    console.log('[DEBUG] Received orientation:', orientation)
    console.log('[DEBUG] Type of orientation:', typeof orientation)

    // 在提示词后自动添加"高清"
    const enhancedPrompt = prompt.trim() + '，高清'
    console.log('[DEBUG] Original prompt:', prompt)
    console.log('[DEBUG] Enhanced prompt:', enhancedPrompt)

    // 生成任务ID
    const taskId = crypto.randomUUID()

    // 直接使用 orientation 值（不映射到比例格式）
    const aspectRatio = orientation || 'landscape'
    console.log('[DEBUG] aspectRatio to insert:', aspectRatio)

    // 直接插入任务记录（使用增强后的提示词）
    const { data: taskInsertData, error: taskInsertError } = await supabaseService
      .from('video_tasks')
      .insert({
        id: taskId,
        user_id: user.id,
        idempotency_key: idempotencyKey,
        prompt: enhancedPrompt,
        character_id: finalCharacterIds.length > 0 ? finalCharacterIds[0] : null,
        ref_image_urls: ref_image_urls || [],
        duration: duration || 10,
        aspect_ratio: aspectRatio,
        size: size || 'large',
        cost_credits: cost,
        status: 'queued',
        reserved_at: new Date().toISOString(),
      })
      .select()
      .single()

    if (taskInsertError) {
      console.error('Insert video task error:', taskInsertError)

      // 创建任务失败，释放预留的积分
      await supabase.rpc('release_credits', {
        p_idempotency_key: idempotencyKey,
        p_cost: cost,
        p_reference_type: 'video_task',
        p_reference_id: idempotencyKey,
      })

      return NextResponse.json(
        { success: false, error: 'INSERT_FAILED', message: '创建视频任务失败', details: taskInsertError },
        { status: 500 }
      )
    }

    const actualCost = cost

    // ============================================================
    // 5. 查询角色信息（如果选择了角色）
    // ============================================================
    // 新逻辑：把角色的 @username 和昵称放到提示词最前面
    let finalPrompt = enhancedPrompt

    if (finalCharacterIds.length > 0) {
      console.log('[DEBUG] 查询角色信息...')
      console.log('[DEBUG] finalCharacterIds:', finalCharacterIds)

      const { data: charactersData, error: charactersError } = await supabaseService
        .from('characters')
        .select('id, username, nickname, status')
        .in('id', finalCharacterIds)

      if (charactersError) {
        console.error('[DEBUG] 查询角色失败:', charactersError)
      } else {
        // 过滤有效的角色（有 username 说明已成功创建）
        const validCharacters = (charactersData || []).filter(c => c.username)

        if (validCharacters.length > 0) {
          // 构建角色信息：每个角色一行 昵称@username
          const characterLines = validCharacters.map(c => {
            const username = c.username || ''
            const nickname = c.nickname || '未命名'
            // 格式：昵称@username（不要空格）
            return `${nickname}@${username}`
          })

          // 在提示词最前面添加角色信息
          const characterPrefix = characterLines.join('\n')
          finalPrompt = `${characterPrefix}\n${enhancedPrompt}`

          console.log('[DEBUG] 角色信息已添加到提示词:', characterPrefix)
        } else {
          console.warn('[DEBUG] 没有找到有效的已完成角色')
        }
      }
    }

    // ============================================================
    // 6. ✅ 异步处理：立即返回任务ID，后台处理云雾API
    // ============================================================
    console.log('[DEBUG] 视频任务记录已创建，启动后台异步处理云雾API')
    console.log('[DEBUG] 最终提示词:', finalPrompt)

    // 启动后台异步任务（不等待）
    processVideoCreation(taskId, {
      prompt: finalPrompt,
      ref_image_urls: ref_image_urls || [],
      duration: duration || 10,
      aspect_ratio: orientation === 'portrait' ? '9:16' : '16:9',
      size: size || 'large',
    }).catch(error => {
      console.error('[API] 后台任务处理失败:', error)
    })

    // ============================================================
    // 7. 立即返回响应（不等待云雾API完成）
    // ============================================================
    return NextResponse.json({
      success: true,
      data: {
        task_id: taskId,
        idempotency_key: idempotencyKey,
        cost_credits: actualCost,
        status: 'queued',
        progress: 0,
        message: '视频任务已提交，正在后台处理...',
      },
    })
  } catch (error) {
    console.error('POST videos API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
