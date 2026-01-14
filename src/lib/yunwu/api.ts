/**
 * 云雾 AI API 客户端
 * 基于 video_generation_system.py 的 TypeScript 实现
 */

const API_TOKEN = process.env.YUNWU_API_TOKEN || ''
const API_BASE_URL = 'https://yunwu.ai'

// API 端点
const CHARACTER_API_URL = `${API_BASE_URL}/sora/v1/characters`
// 图床上传端点（使用 imageproxy 图床服务）
const UPLOAD_API_URL = 'https://imageproxy.zhongzhuan.chat/api/upload'
const VIDEO_CREATE_URL = `${API_BASE_URL}/v1/video/create`
const VIDEO_QUERY_URL = `${API_BASE_URL}/v1/video/query`

// ================================
// 类型定义
// ================================

export interface UploadToImageBedResponse {
  url: string
  message?: string
}

export interface UploadToImageBedParams {
  file: File
}

// ================================
// 图床上传API
// ================================

/**
 * 上传文件到图床
 * @param file 要上传的文件
 * @returns 返回文件URL
 */
export async function uploadToImageBed(params: UploadToImageBedParams): Promise<UploadToImageBedResponse> {
  const { file } = params

  console.log('[DEBUG] 上传文件到云雾图床')
  console.log('[DEBUG] 文件名:', file.name)
  console.log('[DEBUG] 文件大小:', file.size)
  console.log('[DEBUG] 文件类型:', file.type)
  console.log('[DEBUG] 上传 URL:', UPLOAD_API_URL)
  console.log('[DEBUG] API Token 存在:', !!API_TOKEN)
  console.log('[DEBUG] API Token 长度:', API_TOKEN.length)
  console.log('[DEBUG] API Token 前20位:', API_TOKEN.substring(0, 20))

  const formData = new FormData()
  // 确保 file 是 File 对象
  formData.append('file', file, file.name)

  console.log('[DEBUG] FormData 条目:', Array.from(formData.entries()))

  try {
    const response = await fetch(UPLOAD_API_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${API_TOKEN}`,
      },
      body: formData,
      // 添加超时控制
      signal: AbortSignal.timeout(120000), // 2分钟超时
    })

    console.log('[DEBUG] 响应状态:', response.status)
    console.log('[DEBUG] 响应头:', Object.fromEntries(response.headers.entries()))

    const responseText = await response.text()
    console.log('[DEBUG] 响应内容:', responseText)

    if (!response.ok) {
      console.error('[DEBUG] 上传失败，状态码:', response.status)
      console.error('[DEBUG] 响应内容:', responseText)
      throw new Error(`上传文件失败 (${response.status}): ${responseText}`)
    }

    const data = JSON.parse(responseText)
    console.log('[DEBUG] 上传成功响应:', data)

    // 根据API返回格式提取URL
    if (data.url) {
      return { url: data.url }
    } else if (data.data?.url) {
      return { url: data.data.url }
    } else {
      console.error('[DEBUG] 响应中没有找到 URL 字段')
      throw new Error('上传成功但未返回文件URL')
    }
  } catch (error) {
    console.error('[DEBUG] 上传过程出错:', error)
    throw error
  }
}

export interface CreateCharacterParams {
  source_type: 'video' | 'task'
  source_video_url?: string // task 方式下可选
  timestamps?: string
  from_task_id?: string // task 方式下必填
}

export interface CreateCharacterResponse {
  id: string // ch_xxx
  username: string
  permalink: string
  profile_picture_url: string
}

export interface CreateVideoParams {
  prompt: string
  ref_image_urls?: string[]
  duration?: number
  aspect_ratio?: string // '16:9' | '9:16' | '1:1'
  model?: string
  size?: 'large' | 'small'
  watermark?: boolean
  private?: boolean
}

export interface CreateVideoResponse {
  id: string // task_id
  status: string
  progress?: number
  status_update_time: string
}

export interface QueryTaskResponse {
  id: string
  status: 'pending' | 'processing' | 'completed' | 'failed'
  progress?: number
  video_url?: string
  thumbnail_url?: string
  detail?: {
    url?: string
    video_url?: string
    cover_url?: string
    thumbnail_url?: string
    error_message?: string
  }
  status_update_time: string
}

// ================================
// 角色API
// ================================

export async function createCharacter(params: CreateCharacterParams): Promise<CreateCharacterResponse> {
  const { source_type, source_video_url, timestamps = '1,3', from_task_id } = params

  // 构建请求体
  const payload: Record<string, any> = {
    timestamps,
  }

  // 根据来源类型选择参数（url 和 from_task 二选一）
  if (source_type === 'task' && from_task_id) {
    // 使用任务 ID 创建角色
    payload.from_task = from_task_id
    console.log('[createCharacter] 使用任务 ID 创建角色:', from_task_id)
  } else if (source_type === 'video' && source_video_url) {
    // 使用视频 URL 创建角色
    payload.url = source_video_url
    console.log('[createCharacter] 使用视频 URL 创建角色:', source_video_url)
  } else {
    throw new Error(`创建角色参数错误: source_type=${source_type}, from_task_id=${from_task_id}, source_video_url=${source_video_url}`)
  }

  console.log('[createCharacter] 请求体:', JSON.stringify(payload, null, 2))

  const response = await fetch(CHARACTER_API_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${API_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  console.log('[createCharacter] 响应状态:', response.status)

  if (!response.ok) {
    const errorText = await response.text()
    console.error('[createCharacter] 错误响应:', errorText)
    throw new Error(`创建角色失败 (${response.status}): ${errorText}`)
  }

  const data = await response.json()
  console.log('[createCharacter] 原始响应数据:', JSON.stringify(data, null, 2))

  // 处理可能的嵌套数据结构
  let result = data
  if (data.data && typeof data.data === 'object') {
    result = data.data
    console.log('[createCharacter] 提取嵌套数据:', result)
  }

  // 验证必需字段
  if (!result.id) {
    console.error('[createCharacter] 响应缺少 id 字段:', result)
    throw new Error('云雾 API 返回数据格式错误：缺少 id 字段')
  }

  return result as CreateCharacterResponse
}

export async function updateCharacterData(
  characterId: string,
  faceImages: string[]
): Promise<void> {
  // 云雾角色创建后，face_images 会在 createCharacter 响应中返回
  // 这里主要是更新数据库，实际调用在 API Route 中完成
}

// ================================
// 视频API
// ================================

// duration 可用值（秒）
const DURATION_OPTIONS = [10, 15, 25]

function getClosestDuration(duration: number): number {
  return DURATION_OPTIONS.reduce((prev, curr) =>
    Math.abs(curr - duration) < Math.abs(prev - duration) ? curr : prev
  )
}

export async function createVideo(params: CreateVideoParams): Promise<CreateVideoResponse> {
  const {
    prompt,
    ref_image_urls = [],
    duration = 15,
    aspect_ratio = '9:16',
    model = 'sora-2-all', // 使用 sora-2-all 模型
    size = 'large',
    watermark = false,
    private: isPrivate = true,
  } = params

  // 映射 duration
  const finalDuration = getClosestDuration(duration)

  // 将 aspect_ratio 映射为 orientation
  const orientationMap: Record<string, string> = {
    '9:16': 'portrait',   // 竖屏
    '16:9': 'landscape',  // 横屏
    '1:1': 'square',      // 方形
  }
  const orientation = orientationMap[aspect_ratio] || 'portrait'

  // 构建请求体
  const payload: Record<string, any> = {
    model, // sora-2-all
    orientation,  // portrait 或 landscape
    prompt,
    duration: finalDuration,
    size, // large 或 small
    watermark, // 布尔值
  }

  // 添加参考图
  if (ref_image_urls.length > 0) {
    payload.images = ref_image_urls
  }

  console.log('[创建视频] 基础 payload:', JSON.stringify(payload, null, 2))
  console.log('[创建视频] orientation:', orientation)
  console.log('[创建视频] ref_image_urls:', ref_image_urls)
  console.log('[创建视频] payload.images:', payload.images)
  console.log('[创建视频] 发送给云雾 API 的最终 payload:', JSON.stringify(payload, null, 2))

  const response = await fetch(VIDEO_CREATE_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${API_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`创建视频失败: ${error}`)
  }

  return response.json()
}

export async function queryTask(taskId: string): Promise<QueryTaskResponse> {
  const response = await fetch(`${VIDEO_QUERY_URL}?id=${taskId}`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${API_TOKEN}`,
    },
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`查询任务失败: ${error}`)
  }

  return response.json()
}

// ================================
// 工具函数
// ================================

/**
 * 轮询任务状态直到完成
 */
export async function pollTaskUntilComplete(
  taskId: string,
  options: {
    interval?: number // 轮询间隔（毫秒）
    maxAttempts?: number // 最大尝试次数
    onUpdate?: (status: string) => void
  } = {}
): Promise<QueryTaskResponse> {
  const { interval = 3000, maxAttempts = 200, onUpdate } = options

  for (let i = 0; i < maxAttempts; i++) {
    const result = await queryTask(taskId)

    onUpdate?.(result.status)

    // 检查是否完成
    if (result.status === 'completed' || result.status === 'failed') {
      return result
    }

    // 等待后重试
    await new Promise(resolve => setTimeout(resolve, interval))
  }

  throw new Error('任务超时')
}

/**
 * 批量创建视频（带并发控制）
 */
export async function createVideosBatch(
  tasks: CreateVideoParams[],
  options: {
    concurrency?: number // 并发数
    onProgress?: (completed: number, total: number) => void
  } = {}
): Promise<CreateVideoResponse[]> {
  const { concurrency = 2, onProgress } = options
  const results: CreateVideoResponse[] = []
  let completed = 0

  // 分批处理
  for (let i = 0; i < tasks.length; i += concurrency) {
    const batch = tasks.slice(i, i + concurrency)
    const batchResults = await Promise.all(
      batch.map(task => createVideo(task))
    )

    results.push(...batchResults)
    completed += batch.length
    onProgress?.(completed, tasks.length)
  }

  return results
}
