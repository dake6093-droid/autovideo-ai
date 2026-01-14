/**
 * 后台异步任务处理器
 * 用于在后台异步处理云雾API调用，不阻塞主请求
 */

import { createServiceRoleClient } from '@/lib/supabase/client-server'
import { createCharacter, createVideo } from '@/lib/yunwu/api'

/**
 * 异步处理角色创建任务
 * @param characterId 角色ID
 * @param sourceType 来源类型
 * @param sourceVideoUrl 视频URL
 * @param timestamps 时间戳
 * @param fromTaskId 任务ID（可选）
 */
export async function processCharacterCreation(params: {
  characterId: string
  sourceType: 'video' | 'task'
  sourceVideoUrl?: string
  timestamps?: string
  fromTaskId?: string
}) {
  const { characterId, sourceType, sourceVideoUrl, timestamps = '1,3', fromTaskId } = params

  console.log('[异步任务] 开始处理角色创建:', characterId)

  const supabaseService = createServiceRoleClient()

  try {
    // 调用云雾API创建角色
    console.log('[异步任务] 调用云雾API...')
    const yunwuResponse = await createCharacter({
      source_type: sourceType,
      source_video_url: sourceVideoUrl || '',
      timestamps,
      from_task_id: fromTaskId,
    })

    console.log('[异步任务] 云雾API响应:', yunwuResponse)

    // 如果使用 from_task_id 方式创建，需要从 video_tasks 表获取视频 URL
    let finalVideoUrl = sourceVideoUrl || ''
    if (sourceType === 'task' && fromTaskId) {
      const { data: taskData } = await supabaseService
        .from('video_tasks')
        .select('yunwu_video_url')
        .eq('id', fromTaskId)
        .single()

      if (taskData?.yunwu_video_url) {
        finalVideoUrl = taskData.yunwu_video_url
      }
    }

    // 更新角色数据
    const faceImages = yunwuResponse.profile_picture_url
      ? [yunwuResponse.profile_picture_url]
      : []

    const updatePayload: any = {
      yunwu_task_id: yunwuResponse.id,
      yunwu_face_images: faceImages,
      source_video_url: finalVideoUrl,
      status: 'completed',
      updated_at: new Date().toISOString(),
    }

    if (yunwuResponse.profile_picture_url) {
      updatePayload.selected_face_image_url = yunwuResponse.profile_picture_url
    }

    if (yunwuResponse.username) {
      updatePayload.username = yunwuResponse.username
    }

    const { error: updateError } = await supabaseService
      .from('characters')
      .update(updatePayload)
      .eq('id', characterId)

    if (updateError) {
      console.error('[异步任务] 更新角色数据失败:', updateError)
      throw updateError
    }

    console.log('[异步任务] 角色创建完成:', characterId)
    return { success: true, characterId }
  } catch (error: any) {
    console.error('[异步任务] 角色创建失败:', error)

    // 更新角色状态为失败
    try {
      await supabaseService
        .from('characters')
        .update({
          status: 'failed',
          error_message: error?.message || '云雾 API 调用失败',
          updated_at: new Date().toISOString(),
        })
        .eq('id', characterId)
    } catch (updateError) {
      console.error('[异步任务] 更新失败状态时出错:', updateError)
    }

    return { success: false, characterId, error: error?.message }
  }
}

/**
 * 异步处理视频创建任务
 * @param taskId 任务ID
 * @param params 创建视频参数
 */
export async function processVideoCreation(taskId: string, params: {
  prompt: string
  ref_image_urls?: string[]
  duration?: number
  aspect_ratio?: string
  size?: 'large' | 'small'
}) {
  console.log('[异步任务] 开始处理视频创建:', taskId)

  const supabaseService = createServiceRoleClient()

  try {
    // 更新任务状态为运行中
    await supabaseService
      .from('video_tasks')
      .update({ status: 'running' })
      .eq('id', taskId)

    // 调用云雾API创建视频
    console.log('[异步任务] 调用云雾API...')
    const yunwuResponse = await createVideo({
      prompt: params.prompt,
      ref_image_urls: params.ref_image_urls || [],
      duration: params.duration || 10,
      aspect_ratio: params.aspect_ratio || '16:9',
      size: params.size || 'large',
      model: 'sora-2-all',
    })

    console.log('[异步任务] 云雾API响应:', yunwuResponse)

    // 映射云雾状态到数据库状态
    const statusMap: Record<string, string> = {
      'pending': 'queued',
      'processing': 'running',
      'in_progress': 'running',
      'completed': 'succeeded',
      'succeeded': 'succeeded',
      'failed': 'failed',
    }

    const mappedStatus = statusMap[yunwuResponse.status] || yunwuResponse.status || 'queued'

    const updateData: any = {
      yunwu_task_id: yunwuResponse.id,
      status: mappedStatus,
    }

    if (typeof yunwuResponse.progress === 'number') {
      updateData.progress = yunwuResponse.progress
    }

    const { error: updateError } = await supabaseService
      .from('video_tasks')
      .update(updateData)
      .eq('id', taskId)

    if (updateError) {
      console.error('[异步任务] 更新视频任务状态失败:', updateError)
      throw updateError
    }

    console.log('[异步任务] 视频任务已提交:', taskId)
    return { success: true, taskId, yunwuTaskId: yunwuResponse.id }
  } catch (error: any) {
    console.error('[异步任务] 视频创建失败:', error)

    // 更新任务状态为失败
    try {
      await supabaseService
        .from('video_tasks')
        .update({
          status: 'failed',
          error_message: String(error),
        })
        .eq('id', taskId)
    } catch (updateError) {
      console.error('[异步任务] 更新失败状态时出错:', updateError)
    }

    return { success: false, taskId, error: error?.message }
  }
}
