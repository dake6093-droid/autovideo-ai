import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/client-server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'
import { generateIdempotencyKey } from '@/lib/utils'
import { processVideoCreation } from '@/lib/async-tasks'

/**
 * PATCH /api/projects/[id]/shots/[shotId]
 * 更新单个分镜（精修阶段）
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; shotId: string }> }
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

    const { id: projectId, shotId } = await params
    const body = await request.json()

    const {
      prompt,
      duration,
      aspect_ratio,
      character_id,
      ref_image_path,
    } = body

    // 构建更新对象
    const updateData: any = {}
    if (prompt !== undefined) updateData.prompt = prompt.trim()
    if (duration !== undefined) updateData.duration = duration
    if (aspect_ratio !== undefined) updateData.aspect_ratio = aspect_ratio
    if (character_id !== undefined) updateData.character_id = character_id || null
    if (ref_image_path !== undefined) updateData.ref_image_path = ref_image_path || null

    // 更新分镜
    const { data: shot, error } = await supabase
      .from('project_shots')
      .update(updateData)
      .eq('id', shotId)
      .eq('project_id', projectId)
      .eq('user_id', user.id)
      .select()
      .single()

    if (error || !shot) {
      return NextResponse.json(
        { success: false, error: 'UPDATE_FAILED', message: '更新分镜失败' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      data: shot,
    })
  } catch (error) {
    console.error('PATCH shot API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/projects/[id]/shots/[shotId]/generate
 * 生成单个分镜视频
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; shotId: string }> }
) {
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

    const { id: projectId, shotId } = await params

    // 查询分镜信息
    const { data: shot, error: shotError } = await supabase
      .from('project_shots')
      .select('*')
      .eq('id', shotId)
      .eq('project_id', projectId)
      .eq('user_id', user.id)
      .single()

    if (shotError || !shot) {
      return NextResponse.json(
        { success: false, error: 'NOT_FOUND', message: '分镜不存在' },
        { status: 404 }
      )
    }

    // 检查是否已经在生成中
    if (shot.status === 'queued' || shot.status === 'running') {
      return NextResponse.json(
        { success: false, error: 'ALREADY_GENERATING', message: '分镜正在生成中' },
        { status: 400 }
      )
    }

    // 如果已经成功生成且有视频结果，直接返回
    if (shot.status === 'succeeded' && shot.result_video_url) {
      return NextResponse.json({
        success: true,
        data: {
          task_id: shot.last_task_id,
          message: '分镜已生成完成',
        },
      })
    }

    // ============================================================
    // 1. 计算成本
    // ============================================================
    const orientation = shot.aspect_ratio === '9:16' ? 'portrait' : 'landscape'

    const { data: costData, error: costError } = await supabase.rpc('calculate_video_cost', {
      p_duration: shot.duration || 10,
      p_orientation: orientation,
      p_size: 'large',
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
    // 2. 预留积分
    // ============================================================
    const idempotencyKey = generateIdempotencyKey(user.id, `shot_${shotId}`)

    const { data: reserveData, error: reserveError } = await supabase.rpc('reserve_credits', {
      p_idempotency_key: idempotencyKey,
      p_cost: cost,
      p_reference_type: 'project_shot',
      p_reference_id: shotId,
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

    // ============================================================
    // 3. 创建视频任务
    // ============================================================
    const taskId = crypto.randomUUID()

    // 构建提示词（增强）
    let finalPrompt = shot.prompt.trim() + '，高清'

    // 如果有角色，查询角色信息并添加到提示词
    if (shot.character_id) {
      // 支持多角色：逗号分隔的ID字符串
      const characterIds = shot.character_id.split(',').map(id => id.trim()).filter(Boolean)

      if (characterIds.length > 0) {
        // 查询所有角色
        const { data: characters } = await supabaseService
          .from('characters')
          .select('id, username, nickname, status')
          .in('id', characterIds)

        // 将所有角色添加到提示词
        if (characters && characters.length > 0) {
          const characterLines = characters
            .filter(c => c.username) // 只添加已创建成功的角色
            .map(c => {
              const nickname = c.nickname || '未命名'
              const username = c.username || ''
              return `${nickname}@${username}`
            })

          if (characterLines.length > 0) {
            // 多个角色用换行连接
            finalPrompt = characterLines.join('\n') + '\n' + finalPrompt
          }
        }
      }
    }

    // video_tasks 表的 aspect_ratio 使用 landscape/portrait 格式
    const taskAspectRatio = shot.aspect_ratio === '9:16' ? 'portrait' : 'landscape'

    // 插入视频任务记录
    const { data: taskInsertData, error: taskInsertError } = await supabaseService
      .from('video_tasks')
      .insert({
        id: taskId,
        user_id: user.id,
        idempotency_key: idempotencyKey,
        prompt: finalPrompt,
        character_id: shot.character_id,
        ref_image_urls: shot.ref_image_path ? [shot.ref_image_path] : [],
        duration: shot.duration,
        aspect_ratio: taskAspectRatio, // video_tasks 期望 landscape/portrait
        size: 'large',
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
        p_reference_type: 'project_shot',
        p_reference_id: shotId,
      })

      return NextResponse.json(
        { success: false, error: 'INSERT_FAILED', message: '创建视频任务失败' },
        { status: 500 }
      )
    }

    // ============================================================
    // 4. 更新分镜状态
    // ============================================================
    await supabaseService
      .from('project_shots')
      .update({
        last_task_id: taskId,
        status: 'queued',
        cost_credits: cost,
      })
      .eq('id', shotId)

    // ============================================================
    // 5. 启动后台异步处理
    // ============================================================
    processVideoCreation(taskId, {
      prompt: finalPrompt,
      ref_image_urls: shot.ref_image_path ? [shot.ref_image_path] : [],
      duration: shot.duration,
      aspect_ratio: shot.aspect_ratio,
      size: 'large',
    }).catch(error => {
      console.error('[Shot] 后台任务处理失败:', error)
    })

    return NextResponse.json({
      success: true,
      data: {
        task_id: taskId,
        shot_id: shotId,
        cost_credits: cost,
        message: '分镜已开始生成',
      },
    })
  } catch (error) {
    console.error('POST shot generate API error:', error)
    return NextResponse.json(
      { success: false, error: 'INTERNAL_ERROR', message: '服务器内部错误' },
      { status: 500 }
    )
  }
}
