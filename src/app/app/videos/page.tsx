'use client'

import { useEffect, useState, useRef } from 'react'
import Link from 'next/link'
import AppNav from '@/components/AppNav'
import { usePollingWithBackoff } from '@/hooks/usePollingWithBackoff'
import { formatErrorMessage } from '@/lib/error-messages'

interface VideoTask {
  id: string
  prompt: string
  status: string
  yunwu_cover_url?: string
  result_video_url?: string
  cost_credits: number
  duration: number
  aspect_ratio: string
  size: string
  character_id?: string
  ref_image_urls?: string[]
  charged_at?: string
  released_at?: string
  created_at: string
  yunwu_task_id?: string
  progress?: number
  selected?: boolean
  error_message?: string
}

interface Character {
  id: string
  source_video_url: string
  selected_face_image_url?: string
  status: string
  nickname?: string
  username?: string
  yunwu_face_images?: string[]
  sort_index?: number
}

interface CreditsInfo {
  balance: number
  reserved: number
  available: number
}

export default function VideosPage() {
  const [videos, setVideos] = useState<VideoTask[]>([])
  const [characters, setCharacters] = useState<Character[]>([])
  const [credits, setCredits] = useState<CreditsInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [deletingVideoId, setDeletingVideoId] = useState<string | null>(null)
  const [batchDeleting, setBatchDeleting] = useState(false)

  // 视频预览状态
  const [previewVideo, setPreviewVideo] = useState<{ url: string; prompt: string } | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)

  // 提示词预览状态
  const [fullPromptView, setFullPromptView] = useState<string | null>(null)

  // 表单状态
  const [prompt, setPrompt] = useState('')
  const [characterIds, setCharacterIds] = useState<string[]>([])
  const [duration, setDuration] = useState(10)
  const [orientation, setOrientation] = useState('landscape')

  // 参考图片上传状态
  const [referenceImages, setReferenceImages] = useState<string[]>([])
  const [uploadingImage, setUploadingImage] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const imageInputRef = useRef<HTMLInputElement>(null)

  // 角色下拉框状态
  const [showCharacterDropdown, setShowCharacterDropdown] = useState(false)
  const characterDropdownRef = useRef<HTMLDivElement>(null)

  // 幂等性
  const [currentIdempotencyKey, setCurrentIdempotencyKey] = useState<string | null>(null)

  // 使用指数退避轮询（3秒起始，最大30秒）
  usePollingWithBackoff<VideoTask>({
    getPendingItems: () => videos,
    isPending: (v) => ['pending', 'queued', 'running', 'processing'].includes(v.status),
    pollItem: async (video) => {
      const res = await fetch(`/api/videos/${video.id}/status`)
      const data = await res.json()

      if (data.success && data.data) {
        setVideos(prev => prev.map(v =>
          v.id === video.id
            ? {
                ...v,
                status: data.data.status,
                progress: data.data.progress,
                result_video_url: data.data.result_video_url || v.result_video_url,
              }
            : v
        ))
      }
    },
    onError: (video, err) => {
      console.error(`轮询任务 ${video.id} 状态失败:`, err)
    },
  })

  useEffect(() => {
    fetchData()
  }, [])

  // 监控 characters 状态变化（调试用）
  useEffect(() => {
    console.log('[视频页面] characters 状态更新:', {
      count: characters.length,
      characters: characters.map(c => ({ id: c.id, nickname: c.nickname, username: c.username }))
    })
  }, [characters])

  const fetchData = async () => {
    try {
      const [videosRes, charsRes, creditsRes] = await Promise.all([
        fetch('/api/videos'),
        fetch('/api/characters'),
        fetch('/api/credits'),
      ])

      const videosData = await videosRes.json()
      const charsData = await charsRes.json()
      const creditsData = await creditsRes.json()

      console.log('[视频页面] 获取到的角色数据:', charsData)
      console.log('[视频页面] 角色数量:', charsData.data?.length || 0)
      console.log('[视频页面] 所有角色详情:', (charsData.data || []).map((c: Character) => ({ id: c.id, nickname: c.nickname, username: c.username, status: c.status })))
      console.log('[视频页面] 有 username 的角色:', (charsData.data || []).filter((c: Character) => c.username))

      if (videosData.success) setVideos(videosData.data)
      if (charsData.success) setCharacters(charsData.data)
      if (creditsData.success) setCredits(creditsData.data)

      // 处理 API 返回的错误消息
      if (!videosData.success) {
        const errorMsg = formatErrorMessage(videosData)
        alert(errorMsg)
      }
    } catch (err: any) {
      console.error('加载数据失败:', err)
      // 网络错误时显示友好提示
      const errorMsg = err?.message || '网络连接失败，请刷新页面重试'
      if (errorMsg.includes('Failed to fetch') || errorMsg.includes('NetworkError')) {
        alert('网络连接失败，请检查网络后刷新页面')
      }
    } finally {
      setLoading(false)
    }
  }

  // 上传参考图片到云雾图床
  const handleImageUpload = async (file: File): Promise<string> => {
    const formData = new FormData()
    formData.append('file', file)

    const response = await fetch('/api/upload/yunwu', {
      method: 'POST',
      body: formData,
    })

    const data = await response.json()
    if (!data.success) {
      throw new Error(data.message || '图片上传失败')
    }

    return data.data.url
  }

  const handleAddReferenceImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    setUploadingImage(true)

    try {
      const uploadPromises = Array.from(files).map(file => handleImageUpload(file))
      const urls = await Promise.all(uploadPromises)

      setReferenceImages(prev => [...prev, ...urls])
    } catch (err: any) {
      alert(err.message || '图片上传失败，请重试')
    } finally {
      setUploadingImage(false)
      if (imageInputRef.current) {
        imageInputRef.current.value = ''
      }
    }
  }

  const handleRemoveImage = (index: number) => {
    setReferenceImages(prev => prev.filter((_, i) => i !== index))
  }

  // 拖拽事件处理
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
  }

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)

    const files = e.dataTransfer.files
    if (!files || files.length === 0) return

    // 过滤出图片文件
    const imageFiles = Array.from(files).filter(file =>
      file.type.startsWith('image/')
    )

    if (imageFiles.length === 0) {
      alert('请拖拽图片文件')
      return
    }

    setUploadingImage(true)

    try {
      const uploadPromises = imageFiles.map(file => handleImageUpload(file))
      const urls = await Promise.all(uploadPromises)

      setReferenceImages(prev => [...prev, ...urls])
    } catch (err: any) {
      alert(err.message || '图片上传失败，请重试')
    } finally {
      setUploadingImage(false)
    }
  }

  const handleCreateVideo = async (e: React.FormEvent) => {
    e.preventDefault()

    const cost = calculateCost()

    if (!credits || credits.available < cost) {
      alert(`积分不足！需要 ${cost} 积分，可用 ${credits?.available || 0}`)
      return
    }

    // 生成幂等性key
    const key = `video_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`
    setCurrentIdempotencyKey(key)

    // 乐观更新：立即在列表中添加一个"提交中"的记录
    const tempTaskId = `temp_${Date.now()}`
    const optimisticVideo = {
      id: tempTaskId,
      prompt: prompt.trim(),
      status: 'submitting' as const,
      progress: 0,
      cost_credits: cost,
      created_at: new Date().toISOString(),
      selected: false,
      duration,
      aspect_ratio: orientation,
      size: 'large',
      yunwu_task_id: undefined,
      result_video_url: undefined,
      error_message: undefined,
    }

    // 立即添加到列表顶部
    setVideos(prev => [optimisticVideo, ...prev])

    // 保存当前的图片URL（在清空状态之前）
    const currentReferenceImages = [...referenceImages]
    console.log('[前端] 准备创建视频，当前参考图片:', currentReferenceImages)
    console.log('[前端] referenceImages.length:', currentReferenceImages.length)
    console.log('[前端] referenceImages 内容:', JSON.stringify(currentReferenceImages))

    setPrompt('')
    setCharacterIds([])
    setReferenceImages([])
    setDuration(10)
    setOrientation('landscape')

    try {
      const res = await fetch('/api/videos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: optimisticVideo.prompt,
          character_ids: characterIds.length > 0 ? characterIds : null,
          ref_image_urls: currentReferenceImages.length > 0 ? currentReferenceImages : undefined,
          duration,
          orientation,
          idempotency_key: key,
        }),
      })

      const data = await res.json()

      if (data.success) {
        // 用真实的任务ID替换临时ID
        setVideos(prev => prev.map(v =>
          v.id === tempTaskId
            ? {
                ...v,
                id: data.data.task_id,
                status: data.data.status || 'queued',
                progress: data.data.progress || 0,
                yunwu_task_id: data.data.yunwu_task_id,
              }
            : v
        ))
        setCurrentIdempotencyKey(null)
      } else {
        // 失败：移除乐观添加的记录或标记为失败
        setVideos(prev => prev.filter(v => v.id !== tempTaskId))
        setCurrentIdempotencyKey(null)
        if (data.error === 'INSUFFICIENT_BALANCE') {
          alert(`积分不足！可用: ${data.available}, 需要: ${data.required}`)
        } else {
          alert(formatErrorMessage(data))
        }
        await fetchData() // 刷新列表以获取最新状态
      }
    } catch (err) {
      // 网络错误：移除乐观添加的记录
      setVideos(prev => prev.filter(v => v.id !== tempTaskId))
      setCurrentIdempotencyKey(null)
      alert('网络连接失败，请检查网络后重试')
    }
  }

  const handleDeleteVideo = async (id: string) => {
    setDeletingVideoId(id)

    try {
      // 添加30秒超时
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 30000)

      const res = await fetch(`/api/videos/${id}`, {
        method: 'DELETE',
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${res.statusText}`)
      }

      const data = await res.json()

      if (data.success) {
        // 乐观更新：立即从本地列表中移除
        setVideos(prev => prev.filter(v => v.id !== id))

        // 后台刷新数据（不等待）
        fetchData().catch(err => console.error('后台刷新失败:', err))
      } else {
        alert(formatErrorMessage(data))
      }
    } catch (err: any) {
      console.error('删除视频失败:', err)
      if (err.name === 'AbortError') {
        alert('删除超时，请稍后刷新页面查看结果')
      } else {
        alert('删除失败，请检查网络后重试')
      }
    } finally {
      setDeletingVideoId(null)
    }
  }

  const handleRegenerateVideo = async (video: VideoTask) => {
    const cost = calculateCost()

    if (!credits || credits.available < cost) {
      alert(`积分不足！需要 ${cost} 积分，可用 ${credits?.available || 0}`)
      return
    }

    if (!confirm(`确定要重新生成这个视频吗？将消耗 ${cost} 积分。`)) return

    // 生成新的幂等性key
    const key = `video_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`

    // 从原提示词中移除"，高清"后缀，因为创建视频会自动添加
    const originalPrompt = video.prompt.replace(/，高清$/, '')

    try {
      const res = await fetch('/api/videos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: originalPrompt,
          character_id: video.character_id,
          ref_image_urls: video.ref_image_urls,
          duration: video.duration,
          orientation: video.aspect_ratio === '16:9' ? 'landscape' : video.aspect_ratio === '9:16' ? 'portrait' : video.aspect_ratio,
          size: video.size,
          idempotency_key: key,
        }),
      })

      const data = await res.json()

      if (data.success) {
        alert('重新生成任务已提交！')
        fetchData()
      } else {
        if (data.error === 'INSUFFICIENT_BALANCE') {
          alert(`积分不足！可用: ${data.available}, 需要: ${data.required}`)
        } else {
          alert(formatErrorMessage(data))
        }
      }
    } catch (err) {
      alert('网络连接失败，请检查网络后重试')
    }
  }

  const handleBatchDelete = async () => {
    const selectedVideos = videos.filter(v => v.selected)
    if (selectedVideos.length === 0) {
      alert('请先选择要删除的视频')
      return
    }

    if (!confirm(`确定要删除选中的 ${selectedVideos.length} 个视频吗？此操作不可恢复。`)) {
      return
    }

    setBatchDeleting(true)

    try {
      // 添加30秒超时
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 30000)

      await Promise.all(
        selectedVideos.map(v =>
          fetch(`/api/videos/${v.id}`, {
            method: 'DELETE',
            signal: controller.signal,
          })
        )
      )

      clearTimeout(timeoutId)

      // 乐观更新：立即从本地列表中移除所有选中的视频
      const selectedIds = new Set(selectedVideos.map(v => v.id))
      setVideos(prev => prev.filter(v => !selectedIds.has(v.id)))

      // 后台刷新数据（不等待）
      fetchData().catch(err => console.error('后台刷新失败:', err))

      alert(`成功删除 ${selectedVideos.length} 个视频`)
    } catch (err: any) {
      console.error('批量删除失败:', err)
      if (err.name === 'AbortError') {
        alert('批量删除超时，请稍后刷新页面查看结果')
      } else {
        alert('批量删除失败，请检查网络后重试')
      }
    } finally {
      setBatchDeleting(false)
    }
  }

  const handleSelectAll = () => {
    const allSelected = videos.length > 0 && videos.every(v => v.selected)
    setVideos(videos.map(v => ({ ...v, selected: !allSelected })))
  }

  const handleClearSelection = () => {
    setVideos(videos.map(v => ({ ...v, selected: false })))
  }

  const selectedCount = videos.filter(v => v.selected).length

  const getStatusText = (status: string) => {
    const statusMap: Record<string, string> = {
      submitting: '提交中',
      queued: '排队中',
      running: '处理中',
      processing: '处理中',
      succeeded: '已完成',
      failed: '失败',
      canceled: '已取消',
    }
    return statusMap[status] || status
  }

  const getStatusColor = (status: string) => {
    const colorMap: Record<string, string> = {
      submitting: 'bg-blue-100 text-blue-800',
      queued: 'bg-gray-100 text-gray-800',
      running: 'bg-yellow-100 text-yellow-800',
      processing: 'bg-yellow-100 text-yellow-800',
      succeeded: 'bg-green-100 text-green-800',
      failed: 'bg-red-100 text-red-800',
      canceled: 'bg-gray-100 text-gray-600',
    }
    return colorMap[status] || 'bg-gray-100 text-gray-800'
  }

  const calculateCost = () => {
    // 新定价：10秒 = 150积分，15秒 = 200积分
    if (duration === 10) return 150
    if (duration === 15) return 200
    // 其他时长按每秒15积分计算
    return duration * 15
  }

  const cost = calculateCost()
  const isInsufficientCredits = credits ? credits.available < cost : false
  const isCreating = currentIdempotencyKey !== null

  // 打开视频预览
  const handlePreviewVideo = (video: VideoTask) => {
    const videoUrl = video.result_video_url
    if (videoUrl) {
      setPreviewVideo({ url: videoUrl, prompt: video.prompt })
    }
  }

  // 关闭视频预览
  const handleClosePreview = () => {
    if (videoRef.current) {
      videoRef.current.pause()
    }
    setPreviewVideo(null)
  }

  // 当预览视频变化时自动播放
  useEffect(() => {
    if (previewVideo && videoRef.current) {
      videoRef.current.play().catch(err => {
        console.error('自动播放失败:', err)
      })
    }
  }, [previewVideo])

  // ESC 键关闭预览
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && previewVideo) {
        handleClosePreview()
      }
      if (e.key === 'Escape' && fullPromptView) {
        setFullPromptView(null)
      }
      if (e.key === 'Escape' && showCharacterDropdown) {
        setShowCharacterDropdown(false)
      }
    }

    if (previewVideo || fullPromptView || showCharacterDropdown) {
      window.addEventListener('keydown', handleKeyDown)
      return () => window.removeEventListener('keydown', handleKeyDown)
    }
  }, [previewVideo, fullPromptView, showCharacterDropdown])

  // 点击外部关闭角色下拉框
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (characterDropdownRef.current && !characterDropdownRef.current.contains(e.target as Node)) {
        setShowCharacterDropdown(false)
      }
    }

    if (showCharacterDropdown) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [showCharacterDropdown])

  return (
    <div className="min-h-screen bg-[#030305] text-slate-300">
      {/* 背景光效层 */}
      <div className="ambient-glow" />
      <div className="ambient-glow-extra" />

      {/* 导航栏 */}
      <AppNav activePage="videos" />

      {/* 主内容 */}
      <main className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* 创建视频控制区 - 创作引擎布局 */}
        <div className="glass-card rounded-2xl p-0 mb-6 overflow-hidden">
          <form onSubmit={handleCreateVideo} className="flex flex-col lg:flex-row">
            {/* 左侧：输入画布 */}
            <div className="flex-1 p-6 border-b lg:border-b-0 lg:border-r border-white/5">
              {/* 去掉标题，输入框本身就是核心 */}
              <div className="h-full flex flex-col">
                <label className="block text-sm font-medium text-slate-300 mb-3">
                  提示词 <span className="text-violet-400">*</span>
                </label>
                <div className="relative flex-1 min-h-[280px]">
                  {/* 纯净的深色玻璃质感输入框 */}
                  <textarea
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="描述你想要生成的视频内容..."
                    required
                    className="w-full h-full px-5 py-4 bg-white/5 backdrop-blur-xl border border-white/10 rounded-xl focus:outline-none focus:ring-1 focus:ring-purple-500 focus:border-purple-500/50 focus:bg-white/10 resize-none text-white placeholder-slate-500 transition-all duration-300"
                    style={{ minHeight: '280px' }}
                  />
                </div>
                <div className="flex items-center justify-between mt-3">
                  <p className="text-xs text-slate-500">详细描述视频内容，AI 将根据提示词生成视频</p>
                  <span className="text-xs text-slate-500 font-mono">{prompt.length} 字</span>
                </div>
              </div>
            </div>

            {/* 右侧：悬浮控制台 */}
            <div className="lg:w-80 bg-black/20 backdrop-blur-xl border-l border-white/5 p-5 space-y-5">
              <h3 className="text-xs font-medium text-slate-400 uppercase tracking-wider flex items-center gap-2">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
                </svg>
                视频参数
              </h3>

              {/* 时长 - Segmented Control */}
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2.5">时长</label>
                <div className="flex bg-slate-800/50 rounded-lg p-1 border border-white/5">
                  <button
                    type="button"
                    onClick={() => setDuration(10)}
                    className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-all ${
                      duration === 10
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    10 秒
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuration(15)}
                    className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-all ${
                      duration === 15
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    15 秒
                  </button>
                </div>
              </div>

              {/* 方向 - Segmented Control */}
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2.5">方向</label>
                <div className="flex bg-slate-800/50 rounded-lg p-1 border border-white/5">
                  <button
                    type="button"
                    onClick={() => setOrientation('landscape')}
                    className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-all ${
                      orientation === 'landscape'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    横向
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrientation('portrait')}
                    className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-all ${
                      orientation === 'portrait'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    纵向
                  </button>
                </div>
              </div>

              {/* 参考图片 - 支持拖拽上传 */}
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2.5">
                  参考图片
                  <span className="text-slate-500 font-normal ml-1">(可选)</span>
                </label>
                {/* 拖拽上传区域 */}
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`relative transition-all duration-200 ${
                    isDragging
                      ? 'bg-violet-500/10 border-violet-500 border-2 border-dashed'
                      : 'border-slate-600 border'
                  } rounded-lg`}
                >
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/webp"
                    multiple
                    disabled={isCreating || uploadingImage}
                    onChange={handleAddReferenceImage}
                    className="w-full px-4 py-2.5 bg-transparent border-0 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-500 disabled:opacity-50 text-white text-sm file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-transparent file:text-white hover:file:bg-white/5 transition-all cursor-pointer"
                  />
                  {/* 拖拽提示层 */}
                  {isDragging && (
                    <div className="absolute inset-0 flex items-center justify-center bg-violet-500/10 rounded-lg pointer-events-none">
                      <div className="text-center">
                        <svg className="w-8 h-8 mx-auto mb-2 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                        </svg>
                        <p className="text-sm font-medium text-violet-300">松开即可上传图片</p>
                      </div>
                    </div>
                  )}
                </div>
                {referenceImages.length > 0 && (
                  <div className="mt-3 flex gap-2 overflow-x-auto pb-2">
                    {referenceImages.map((url, index) => (
                      <div key={index} className="relative flex-shrink-0 group">
                        <img
                          src={url}
                          alt={`参考图 ${index + 1}`}
                          className="w-16 h-16 object-cover rounded-lg border border-white/10"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(index)}
                          disabled={isCreating}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-red-500/90 hover:bg-red-500 text-white rounded-full text-xs flex items-center justify-center transition-colors disabled:opacity-50 shadow-lg"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 角色选择 - 新设计 */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <label className="text-sm font-medium text-slate-300">
                    角色
                    <span className="text-slate-500 font-normal ml-1">(可选，可多选)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowCharacterDropdown(!showCharacterDropdown)}
                    className="text-xs text-violet-400 hover:text-violet-300 transition-colors"
                  >
                    {showCharacterDropdown ? '收起' : '展开选择'}
                  </button>
                </div>

                {/* 已选提示 */}
                {characterIds.length > 0 && (
                  <div className="mb-3 px-3 py-2 bg-violet-500/10 border border-violet-500/20 rounded-lg">
                    <span className="text-sm text-violet-300">
                      已选择 <strong>{characterIds.length}</strong> 个角色
                    </span>
                  </div>
                )}

                {/* 角色卡片网格 */}
                {showCharacterDropdown && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-1">
                    {characters.length === 0 ? (
                      <div className="col-span-full py-8 text-center text-sm text-slate-500 border-2 border-dashed border-white/10 rounded-lg">
                        还没有可用角色，请先在
                        <Link href="/app/characters" className="text-violet-400 hover:text-violet-300 mx-1">
                          角色管理
                        </Link>
                        中创建
                      </div>
                    ) : (
                      characters.map((c) => (
                        <label
                          key={c.id}
                          className={`relative group cursor-pointer transition-all ${
                            characterIds.includes(c.id)
                              ? 'ring-2 ring-violet-500 bg-violet-500/10'
                              : 'hover:bg-white/5 bg-white/5'
                          } rounded-xl p-3 border ${
                            characterIds.includes(c.id)
                              ? 'border-violet-500/50'
                              : 'border-white/10'
                          }`}
                        >
                          {/* 选中标记 */}
                          <div className="absolute top-2 right-2 z-10">
                            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${
                              characterIds.includes(c.id)
                                ? 'bg-violet-500 border-violet-500'
                                : 'border-white/30 group-hover:border-white/50'
                            }`}>
                              {characterIds.includes(c.id) && (
                                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                </svg>
                              )}
                            </div>
                          </div>

                          {/* 隐藏的复选框 */}
                          <input
                            type="checkbox"
                            checked={characterIds.includes(c.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setCharacterIds([...characterIds, c.id])
                              } else {
                                setCharacterIds(characterIds.filter(id => id !== c.id))
                              }
                            }}
                            className="sr-only"
                          />

                          {/* 角色头像 */}
                          <div className="aspect-square rounded-lg overflow-hidden bg-slate-800 mb-2 border border-white/10">
                            {c.selected_face_image_url || (c.yunwu_face_images && c.yunwu_face_images[0]) ? (
                              <img
                                src={c.selected_face_image_url || c.yunwu_face_images?.[0]}
                                alt={c.nickname || '角色'}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <svg className="w-8 h-8 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                                </svg>
                              </div>
                            )}
                          </div>

                          {/* 角色信息 */}
                          <div className="space-y-0.5">
                            <p className="text-sm font-medium text-white truncate pr-6">
                              {c.nickname || '未命名'}
                            </p>
                            {c.username && (
                              <p className="text-xs text-slate-400 truncate">@{c.username}</p>
                            )}
                          </div>
                        </label>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* 已选角色预览 */}
              {characterIds.length > 0 && (
                <div className="px-1">
                  <div className="bg-violet-500/5 border border-violet-500/20 rounded-lg p-3">
                    <div className="flex items-center gap-2 mb-2">
                      <svg className="w-4 h-4 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                      <span className="text-xs font-medium text-violet-300">已选角色</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {characters
                        .filter(c => characterIds.includes(c.id))
                        .map(c => (
                          <div
                            key={c.id}
                            className="flex items-center gap-2 bg-black/30 rounded-lg px-2 py-1.5 border border-white/10"
                          >
                            {/* 头像 */}
                            <div className="w-6 h-6 rounded-md overflow-hidden bg-slate-700 flex-shrink-0">
                              {c.selected_face_image_url || (c.yunwu_face_images && c.yunwu_face_images[0]) ? (
                                <img
                                  src={c.selected_face_image_url || c.yunwu_face_images?.[0]}
                                  alt={c.nickname || '角色'}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                  <svg className="w-3 h-3 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                                  </svg>
                                </div>
                              )}
                            </div>
                            {/* 名字 */}
                            <span className="text-xs text-white truncate max-w-[80px]">
                              {c.nickname || '未命名'}
                            </span>
                            {/* 移除按钮 */}
                            <button
                              type="button"
                              onClick={() => setCharacterIds(characterIds.filter(id => id !== c.id))}
                              className="text-slate-400 hover:text-red-400 transition-colors flex-shrink-0"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                              </svg>
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 积分不足提示 */}
              {isInsufficientCredits && (
                <div className="bg-red-900/20 border border-red-500/30 rounded-lg p-3 flex items-start gap-2">
                  <svg className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p className="text-sm text-red-400">
                    积分不足！需要 {cost} 积分，可用 {credits?.available || 0}
                  </p>
                </div>
              )}

              {/* 提交按钮 - 强化版 */}
              <div className="pt-3 border-t border-white/5">
                {/* 积分信息整合在按钮上方 */}
                <div className="flex items-center justify-between mb-3 px-1">
                  <span className="text-xs text-slate-400">预计消耗</span>
                  <div className="flex items-baseline gap-1">
                    <span className="text-xl font-bold text-violet-300 font-mono">{cost}</span>
                    <span className="text-xs text-slate-500">积分</span>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={isCreating || isInsufficientCredits}
                  className="w-full h-14 bg-gradient-to-r from-violet-600 via-purple-600 to-violet-700 hover:from-violet-500 hover:to-purple-600 text-white rounded-xl font-semibold text-base shadow-lg hover:shadow-xl hover:shadow-purple-500/30 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none relative overflow-hidden group"
                >
                  {/* 流光动画 */}
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-1000"></div>
                  <span className="relative z-10 flex items-center justify-center gap-2">
                    {isCreating ? (
                      <>
                        <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        创建中...
                      </>
                    ) : (
                      <>
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                        </svg>
                        生成视频
                      </>
                    )}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* 视频列表 - 媒体流列表设计 */}
        <div className="glass-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-white/5 flex justify-between items-center">
            <h2 className="text-lg font-semibold text-white">生成记录</h2>
            <div className="flex gap-2">
              {videos.length > 0 && (
                <button
                  onClick={handleBatchDelete}
                  disabled={batchDeleting}
                  className="px-3 py-1 text-sm text-red-400 border border-red-500/30 rounded hover:bg-red-500/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {batchDeleting ? '批量删除中...' : '批量删除'}
                </button>
              )}

              {selectedCount > 0 && (
                <>
                  <span className="text-sm text-slate-400">
                    已选 {selectedCount} / {videos.length}
                  </span>
                  <button
                    onClick={handleClearSelection}
                    className="px-3 py-1 text-sm text-slate-400 border border-white/10 rounded hover:bg-white/5 transition-colors"
                  >
                    取消选择
                  </button>
                </>
              )}

              {videos.length > 0 && selectedCount === 0 && (
                <button
                  onClick={handleSelectAll}
                  className="px-3 py-1 text-sm text-slate-400 border border-white/10 rounded hover:bg-white/5 transition-colors"
                >
                  全选
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <div className="text-center py-12 text-slate-300">加载中...</div>
          ) : videos.length === 0 ? (
            <div className="text-center py-12 text-slate-500">
              <p className="mb-4">还没有视频任务，在上方创建第一个视频吧！</p>
            </div>
          ) : (
            <div className="p-4 space-y-3">
              {videos.map((video) => (
                <div
                  key={video.id}
                  className="group relative flex items-center gap-4 p-4 bg-white/5 border border-white/5 rounded-xl hover:bg-white/10 hover:border-white/10 transition-all duration-300"
                >
                  {/* 左侧：复选框 + 16:9 缩略图 */}
                  <div className="flex items-center gap-4 flex-shrink-0">
                    <div className="relative">
                      <input
                        type="checkbox"
                        checked={video.selected || false}
                        onChange={(e) => {
                          const checked = e.target.checked
                          setVideos(videos.map(v =>
                            v.id === video.id ? { ...v, selected: checked } : v
                          ))
                        }}
                        className="peer w-4 h-4 appearance-none cursor-pointer rounded bg-white/10 border border-white/20 checked:bg-purple-500 checked:border-purple-500 transition-all duration-200 flex-shrink-0"
                      />
                      <svg className="absolute top-0 left-0 w-3.5 h-3.5 text-white pointer-events-none opacity-0 peer-checked:opacity-100 transition-opacity" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <div className="relative w-40 h-24 flex-shrink-0 bg-slate-900/50 rounded-lg overflow-hidden">
                      {video.status === 'succeeded' && video.result_video_url ? (
                        <video
                          src={video.result_video_url}
                          className="w-full h-full object-cover"
                          onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
                          onMouseLeave={(e) => e.currentTarget.pause()}
                          muted
                        />
                      ) : (video.status === 'queued' || video.status === 'running' || video.status === 'processing' || video.status === 'submitting') ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-slate-900/50 animate-pulse">
                          <div className="text-center">
                            <div className="inline-block animate-spin rounded-full h-6 w-6 border-2 border-violet-600 border-t-transparent mb-1"></div>
                            <p className="text-xs text-slate-300">{video.progress || 0}%</p>
                          </div>
                        </div>
                      ) : video.status === 'failed' ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-red-900/20">
                          <svg className="w-8 h-8 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </div>
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center bg-slate-900/50">
                          <span className="text-xs text-slate-400">等待中</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 中间：提示词 + 状态 */}
                  <div className="flex-1 min-w-0">
                    <button
                      onClick={() => setFullPromptView(video.prompt)}
                      className="text-sm text-white text-left hover:text-violet-400 hover:underline cursor-pointer w-full block mb-2 line-clamp-2"
                      title="点击查看完整提示词"
                    >
                      {video.prompt}
                    </button>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`status-badge ${getStatusColor(video.status).replace('text-', 'text-')} inline-flex`}>
                        {getStatusText(video.status)}
                      </span>
                      {(video.status === 'queued' || video.status === 'running' || video.status === 'processing') && (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-300 data-mono">{video.progress || 0}%</span>
                          <div className="w-16 bg-slate-800/50 rounded-full h-1.5">
                            <div
                              className="bg-gradient-to-r from-violet-600 to-cyan-500 h-1.5 rounded-full transition-all duration-500"
                              style={{ width: `${video.progress || 0}%` }}
                            />
                          </div>
                        </div>
                      )}
                      <span className="text-xs text-slate-500 data-mono">{new Date(video.created_at).toLocaleString()}</span>
                    </div>
                  </div>

                  {/* 右侧：操作按钮 - 图标化设计 */}
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {/* 预览图标 - 仅成功视频显示 */}
                    {video.status === 'succeeded' && video.result_video_url && (
                      <button
                        onClick={() => handlePreviewVideo(video)}
                        className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 hover:text-white hover:bg-white/5 transition-all duration-200"
                        title="预览视频"
                      >
                        <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      </button>
                    )}

                    {/* 下载图标 - 仅成功视频显示 */}
                    {video.status === 'succeeded' && video.result_video_url && (
                      <a
                        href={video.result_video_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 hover:text-violet-400 hover:bg-violet-500/5 transition-all duration-200"
                        title="下载视频"
                      >
                        <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M7 10l5 5 5-5" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 15V3" />
                        </svg>
                      </a>
                    )}

                    {/* 重生成图标 - 紫色高亮（成功或失败的视频显示） */}
                    {(video.status === 'succeeded' || video.status === 'failed') && (
                      <button
                        onClick={() => handleRegenerateVideo(video)}
                        className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 hover:text-violet-400 hover:bg-violet-500/5 transition-all duration-200"
                        title="重新生成此视频"
                      >
                        <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M23 4v6h-6" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M1 20v-6h6" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
                        </svg>
                      </button>
                    )}

                    {/* 删除图标 - 红色警示 */}
                    <button
                      onClick={() => handleDeleteVideo(video.id)}
                      disabled={deletingVideoId === video.id}
                      className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/5 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:text-slate-500 disabled:hover:bg-transparent"
                      title={deletingVideoId === video.id ? '删除中...' : '删除视频'}
                    >
                      {deletingVideoId === video.id ? (
                        <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                      ) : (
                        <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* 视频预览模态框 */}
      {previewVideo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={handleClosePreview}
        >
          <div
            className="relative w-full max-w-5xl max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 视频标题 */}
            <div className="mb-3 flex-shrink-0">
              <p className="text-white text-lg truncate">{previewVideo.prompt}</p>
            </div>

            {/* 视频播放器容器 */}
            <div className="flex-1 min-h-0 flex items-center">
              <video
                ref={videoRef}
                src={previewVideo.url}
                controls
                autoPlay
                className="w-full max-h-[60vh] rounded-lg shadow-2xl"
              />
            </div>

            {/* 底部关闭按钮 */}
            <div className="flex flex-col items-center mt-4 gap-2 flex-shrink-0">
              <button
                onClick={handleClosePreview}
                className="px-8 py-3 bg-violet-600 hover:bg-violet-700 text-white rounded-lg font-medium transition-all flex items-center gap-2 shadow-lg"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
                关闭预览
              </button>
              <p className="text-white/50 text-xs">点击背景或按 ESC 键也可关闭</p>
            </div>
          </div>
        </div>
      )}

      {/* 提示词完整内容模态框 */}
      {fullPromptView && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setFullPromptView(null)}
        >
          <div
            className="relative max-w-3xl w-full mx-4 bg-slate-900/40 rounded-lg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 头部 */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-white/5">
              <h3 className="text-lg font-semibold text-white">完整提示词</h3>
              <button
                onClick={() => setFullPromptView(null)}
                className="text-slate-300 hover:text-white transition-colors"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* 内容 */}
            <div className="px-6 py-4 max-h-96 overflow-y-auto">
              <p className="text-white whitespace-pre-wrap break-words leading-relaxed">
                {fullPromptView}
              </p>
            </div>

            {/* 底部 */}
            <div className="px-6 py-4 border-t border-white/5 flex justify-end gap-3">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(fullPromptView)
                  alert('已复制到剪贴板')
                }}
                className="px-4 py-2 bg-violet-600 text-white rounded-lg hover:bg-violet-600-dark transition-colors"
              >
                复制提示词
              </button>
              <button
                onClick={() => setFullPromptView(null)}
                className="px-4 py-2 bg-slate-800/50 text-white rounded-lg hover:bg-slate-800/50-dark transition-colors"
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 底部版权信息 */}
      <footer className="py-8 bg-black/30 border-t border-white/5 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 text-center">
          <p className="text-slate-500 text-sm">
            © 2026 AutoVideo AI. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  )
}
