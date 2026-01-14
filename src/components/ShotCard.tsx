'use client'

import { useState, useRef, useEffect } from 'react'
import { ArrowLeftFromLine, ArrowRightFromLine, GripVertical } from 'lucide-react'

// 图片上传处理函数
const handleImageUpload = async (file: File): Promise<string> => {
  const formData = new FormData()
  formData.append('file', file)

  const response = await fetch('/api/upload/yunwu', {
    method: 'POST',
    body: formData,
  })

  const data = await response.json()
  if (!data.success) {
    throw new Error(data.message || '上传失败')
  }
  return data.data.url
}

interface Character {
  id: string
  nickname?: string
  username?: string
  status: string
  selected_face_image_url?: string
  yunwu_face_images?: string[]
}

interface ShotCardProps {
  shot: {
    id: string
    shot_index: number
    prompt: string
    duration: number
    aspect_ratio: string
    character_id: string | null
    ref_image_path: string | null
    status: string
    result_video_url: string | null
    last_task_id: string | null
    cost_credits: number
    error_message: string | null
    progress?: number
  }
  displayIndex?: number // 视觉序号（数组索引+1），用于拖拽后正确显示
  characters: Character[]
  onUpdate: (shotId: string, data: any) => Promise<void>
  onGenerate: (shotId: string) => Promise<void>
  onRefresh: () => void
  onInsertBefore?: (shotId: string) => void
  onInsertAfter?: (shotId: string) => void
  isDragging?: boolean
  dragHandleProps?: any
}

export default function ShotCard({ shot, displayIndex, characters, onUpdate, onGenerate, onRefresh, onInsertBefore, onInsertAfter, isDragging, dragHandleProps }: ShotCardProps) {
  const [editing, setEditing] = useState(false)
  const [prompt, setPrompt] = useState(shot.prompt)
  const [duration, setDuration] = useState(shot.duration)
  const [aspectRatio, setAspectRatio] = useState(shot.aspect_ratio)
  // 将单个 character_id 转换为数组
  const [characterIds, setCharacterIds] = useState<string[]>(
    shot.character_id ? [shot.character_id] : []
  )
  const [referenceImage, setReferenceImage] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showCharacterDropdown, setShowCharacterDropdown] = useState(false)

  // 拖拽状态
  const [isCardDragging, setIsCardDragging] = useState(false)
  const [isEditAreaDragging, setIsEditAreaDragging] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)

  // 点击外部关闭下拉框
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowCharacterDropdown(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // 获取状态显示
  const getStatusDisplay = () => {
    switch (shot.status) {
      case 'draft':
        return { text: '草稿', color: 'text-gray-400', bg: 'bg-gray-500/20' }
      case 'pending':
      case 'queued':
        return { text: '排队中', color: 'text-yellow-400', bg: 'bg-yellow-500/20' }
      case 'running':
      case 'processing':
        return { text: '生成中', color: 'text-blue-400', bg: 'bg-blue-500/20' }
      case 'succeeded':
        return { text: '已完成', color: 'text-green-400', bg: 'bg-green-500/20' }
      case 'failed':
        return { text: '失败', color: 'text-red-400', bg: 'bg-red-500/20' }
      case 'canceled':
        return { text: '已取消', color: 'text-gray-400', bg: 'bg-gray-500/20' }
      default:
        return { text: shot.status, color: 'text-gray-400', bg: 'bg-gray-500/20' }
    }
  }

  const statusDisplay = getStatusDisplay()

  // 处理保存
  const handleSave = async () => {
    setSaving(true)
    try {
      let refImagePath = shot.ref_image_path

      // 如果有新图片，先上传
      if (referenceImage) {
        const formData = new FormData()
        formData.append('file', referenceImage)

        const uploadRes = await fetch('/api/upload/yunwu', {
          method: 'POST',
          body: formData,
        })

        const uploadData = await uploadRes.json()

        if (uploadData.success) {
          refImagePath = uploadData.data.url
        } else {
          throw new Error(uploadData.message || '上传失败')
        }
      }

      // 更新分镜 - 将多个角色ID转换为逗号分隔的字符串
      await onUpdate(shot.id, {
        prompt,
        duration,
        aspect_ratio: aspectRatio,
        character_id: characterIds.length > 0 ? characterIds.join(',') : null,
        ref_image_path: refImagePath,
      })

      setEditing(false)
    } catch (error) {
      console.error('Failed to save shot:', error)
      alert('保存失败')
    } finally {
      setSaving(false)
    }
  }

  // 处理生成
  const handleGenerate = async () => {
    setGenerating(true)
    try {
      await onGenerate(shot.id)
    } finally {
      setGenerating(false)
    }
  }

  // 卡片级拖拽处理（非编辑状态下，直接拖拽图片到卡片上传参考图）
  const handleCardDragOver = (e: React.DragEvent) => {
    if (editing) return // 编辑状态下不处理卡片拖拽
    e.preventDefault()
    e.stopPropagation()
    setIsCardDragging(true)
  }

  const handleCardDragLeave = (e: React.DragEvent) => {
    if (editing) return
    e.preventDefault()
    e.stopPropagation()
    setIsCardDragging(false)
  }

  const handleCardDrop = async (e: React.DragEvent) => {
    if (editing) return
    e.preventDefault()
    e.stopPropagation()
    setIsCardDragging(false)

    const files = e.dataTransfer.files
    if (!files || files.length === 0) return

    const imageFile = Array.from(files).find(file => file.type.startsWith('image/'))
    if (!imageFile) {
      alert('请拖拽图片文件')
      return
    }

    setUploading(true)
    try {
      const imageUrl = await handleImageUpload(imageFile)
      // 直接更新分镜的参考图
      await onUpdate(shot.id, {
        ref_image_path: imageUrl,
      })
    } catch (error: any) {
      alert(error.message || '图片上传失败')
    } finally {
      setUploading(false)
    }
  }

  // 编辑区域拖拽处理（编辑状态下，参考图上传区域的拖拽）
  const handleEditAreaDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsEditAreaDragging(true)
  }

  const handleEditAreaDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsEditAreaDragging(false)
  }

  const handleEditAreaDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsEditAreaDragging(false)

    const files = e.dataTransfer.files
    if (!files || files.length === 0) return

    const imageFile = Array.from(files).find(file => file.type.startsWith('image/'))
    if (!imageFile) {
      alert('请拖拽图片文件')
      return
    }

    setReferenceImage(imageFile)
  }

  // 获取选中的角色
  const selectedCharacters = characters.filter(c => characterIds.includes(c.id))

  // 格式化时长显示
  const formatDuration = (seconds: number) => {
    if (seconds >= 60) {
      const mins = Math.floor(seconds / 60)
      const secs = seconds % 60
      return `${mins}分${secs}秒`
    }
    return `${seconds}秒`
  }

  // 格式化比例显示
  const formatAspectRatio = (ratio: string) => {
    switch (ratio) {
      case '16:9':
        return '横屏 (16:9)'
      case '9:16':
        return '竖屏 (9:16)'
      case '1:1':
        return '方形 (1:1)'
      default:
        return ratio
    }
  }

  return (
    <div
      className={`bg-white/5 backdrop-blur-xl border rounded-2xl overflow-hidden transition-all duration-300 ${
        isDragging ? 'opacity-50 scale-95 shadow-2xl' : ''
      } ${
        isCardDragging && !editing ? 'border-violet-500 border-2 border-dashed bg-violet-500/5' : 'border-white/10 hover:border-purple-500/30'
      }`}
      onDragOver={handleCardDragOver}
      onDragLeave={handleCardDragLeave}
      onDrop={handleCardDrop}
    >
      {/* 顶部信息栏 */}
      <div className="p-4 border-b border-white/10">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            {/* 拖拽手柄 */}
            {dragHandleProps && (
              <button
                {...dragHandleProps}
                className="cursor-grab active:cursor-grabbing text-gray-500 hover:text-gray-300 transition-colors"
                title="拖拽排序"
              >
                <GripVertical className="w-4 h-4" />
              </button>
            )}
            <span className="text-sm font-mono text-purple-400">#{displayIndex ?? shot.shot_index}</span>
          </div>
          <span className={`px-2 py-1 rounded-lg text-xs font-medium ${statusDisplay.bg} ${statusDisplay.color}`}>
            {statusDisplay.text}
          </span>
        </div>

        {/* 进度条（仅在生成中显示） */}
        {(shot.status === 'queued' || shot.status === 'running' || shot.status === 'processing') && (
          <div className="mb-2">
            <div className="flex justify-between text-xs mb-1">
              <span className="text-gray-400">生成进度</span>
              <span className="text-purple-400">{shot.progress || 0}%</span>
            </div>
            <div className="h-2 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-purple-500 to-cyan-500 transition-all duration-300"
                style={{ width: `${shot.progress || 0}%` }}
              />
            </div>
          </div>
        )}

        {/* 提示词 */}
        <p className="text-sm text-gray-300 line-clamp-2 mb-2 min-h-[2.5rem]">
          {shot.prompt}
        </p>

        {/* 元信息 */}
        <div className="flex gap-3 text-xs text-gray-500">
          <span>{formatDuration(shot.duration)}</span>
          <span>{formatAspectRatio(shot.aspect_ratio)}</span>
          {selectedCharacters.length > 0 && (
            <span className="text-purple-400">
              {selectedCharacters.map(c => `${c.nickname || c.username}`).join(', ')}
            </span>
          )}
          {shot.cost_credits > 0 && (
            <span className="text-yellow-400">{shot.cost_credits} 积分</span>
          )}
        </div>
      </div>

      {/* 卡片级拖拽提示层 */}
      {isCardDragging && !editing && (
        <div className="absolute inset-0 flex items-center justify-center bg-violet-500/10 backdrop-blur-sm rounded-2xl pointer-events-none z-20">
          <div className="text-center">
            <svg className="w-12 h-12 mx-auto mb-3 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <p className="text-base font-medium text-violet-300">松开即可上传参考图</p>
            <p className="text-sm text-violet-400/70 mt-1">{uploading ? '上传中...' : '支持 JPG、PNG、WebP'}</p>
          </div>
        </div>
      )}

      {/* 内容区 */}
      <div className="p-4">
        {shot.result_video_url ? (
          /* 视频播放器 */
          <div className="aspect-video bg-black rounded-lg overflow-hidden mb-3">
            <video
              src={shot.result_video_url}
              controls
              className="w-full h-full object-contain"
            />
          </div>
        ) : shot.ref_image_path ? (
          /* 参考图 */
          <div className="aspect-video bg-black rounded-lg overflow-hidden mb-3">
            <img
              src={shot.ref_image_path}
              alt="参考图"
              className="w-full h-full object-contain"
            />
          </div>
        ) : (
          /* 占位符 */
          <div className="aspect-video bg-white/5 rounded-lg flex items-center justify-center mb-3">
            <span className="text-gray-600 text-sm">暂无预览</span>
          </div>
        )}

        {/* 错误信息 */}
        {shot.status === 'failed' && shot.error_message && (
          <div className="mb-3 p-3 bg-red-500/20 border border-red-500/30 rounded-lg">
            <p className="text-sm text-red-400">{shot.error_message}</p>
          </div>
        )}

        {/* 编辑区 */}
        {editing ? (
          <div className="space-y-3">
            {/* 提示词编辑 */}
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1">提示词</label>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={3}
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-purple-500 focus:outline-none text-sm resize-none"
              />
            </div>

            {/* 参数设置 */}
            <div className="grid grid-cols-2 gap-3">
              {/* 时长 */}
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1">时长（秒）</label>
                <select
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-purple-500 focus:outline-none text-sm"
                >
                  <option value={10}>10 秒</option>
                  <option value={15}>15 秒</option>
                </select>
              </div>

              {/* 比例 */}
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1">比例</label>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value)}
                  className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg focus:border-purple-500 focus:outline-none text-sm"
                >
                  <option value="16:9">横屏 (16:9)</option>
                  <option value="9:16">竖屏 (9:16)</option>
                </select>
              </div>
            </div>

            {/* 角色选择 - 多选卡片 */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-medium text-gray-400">角色（可选，可多选）</label>
                <button
                  type="button"
                  onClick={() => setShowCharacterDropdown(!showCharacterDropdown)}
                  className="text-xs text-violet-400 hover:text-violet-300 transition-colors"
                >
                  {showCharacterDropdown ? '收起' : '展开'}
                </button>
              </div>

              {/* 已选角色预览 */}
              {characterIds.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-2">
                  {selectedCharacters.map(c => (
                    <div
                      key={c.id}
                      className="flex items-center gap-1.5 bg-violet-500/10 border border-violet-500/30 rounded-lg px-2 py-1"
                    >
                      {c.selected_face_image_url || c.yunwu_face_images?.[0] ? (
                        <img
                          src={c.selected_face_image_url || c.yunwu_face_images?.[0]}
                          alt={c.nickname || '角色'}
                          className="w-4 h-4 rounded object-cover"
                        />
                      ) : null}
                      <span className="text-xs text-violet-300 truncate max-w-[60px]">
                        {c.nickname || c.username || '角色'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCharacterIds(prev => prev.filter(id => id !== c.id))}
                        className="text-violet-400 hover:text-red-400 transition-colors"
                      >
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* 角色卡片网格 */}
              {showCharacterDropdown && (
                <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto p-1">
                  {characters.filter(c => c.status === 'completed').length === 0 ? (
                    <div className="col-span-full py-4 text-center text-xs text-gray-500">
                      还没有可用角色
                    </div>
                  ) : (
                    characters
                      .filter(c => c.status === 'completed')
                      .map(c => (
                        <label
                          key={c.id}
                          className={`relative group cursor-pointer transition-all ${
                            characterIds.includes(c.id)
                              ? 'ring-2 ring-violet-500 bg-violet-500/10'
                              : 'hover:bg-white/5 bg-white/5'
                          } rounded-lg p-2 border ${
                            characterIds.includes(c.id)
                              ? 'border-violet-500/50'
                              : 'border-white/10'
                          }`}
                        >
                          {/* 选中标记 */}
                          <div className="absolute top-1.5 right-1.5 z-10">
                            <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition-all ${
                              characterIds.includes(c.id)
                                ? 'bg-violet-500 border-violet-500'
                                : 'border-white/30 group-hover:border-white/50'
                            }`}>
                              {characterIds.includes(c.id) && (
                                <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                  <path d="M5 13l4 4L19 7" />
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
                          <div className="aspect-square rounded-md overflow-hidden bg-slate-800 mb-1.5 border border-white/10">
                            {c.selected_face_image_url || c.yunwu_face_images?.[0] ? (
                              <img
                                src={c.selected_face_image_url || c.yunwu_face_images?.[0]}
                                alt={c.nickname || '角色'}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <svg className="w-6 h-6 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                                </svg>
                              </div>
                            )}
                          </div>

                          {/* 角色名字 */}
                          <p className="text-xs text-white truncate pr-4">
                            {c.nickname || c.username || '未命名'}
                          </p>
                        </label>
                      ))
                  )}
                </div>
              )}
            </div>

            {/* 参考图上传 - 支持拖拽 */}
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1">参考图（可选）</label>
              <div
                onDragOver={handleEditAreaDragOver}
                onDragLeave={handleEditAreaDragLeave}
                onDrop={handleEditAreaDrop}
                className={`relative transition-all duration-200 ${
                  isEditAreaDragging
                    ? 'bg-violet-500/10 border-violet-500 border-2 border-dashed'
                    : ''
                } rounded-lg`}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  onChange={(e) => setReferenceImage(e.target.files?.[0] || null)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm hover:bg-white/10 transition-colors"
                >
                  {referenceImage ? referenceImage.name : shot.ref_image_path ? '更换参考图' : '上传参考图'}
                </button>
                {/* 编辑区域拖拽提示层 */}
                {isEditAreaDragging && (
                  <div className="absolute inset-0 flex items-center justify-center bg-violet-500/10 rounded-lg pointer-events-none">
                    <div className="text-center">
                      <svg className="w-6 h-6 mx-auto mb-1 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                      </svg>
                      <p className="text-xs font-medium text-violet-300">松开即可上传</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 操作按钮 */}
            <div className="flex gap-2">
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex-1 px-4 py-2 bg-purple-600 hover:bg-purple-700 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
              >
                {saving ? '保存中...' : '保存'}
              </button>
              <button
                onClick={() => {
                  setEditing(false)
                  setPrompt(shot.prompt)
                  setDuration(shot.duration)
                  setAspectRatio(shot.aspect_ratio)
                  setCharacterIds(shot.character_id ? [shot.character_id] : [])
                  setReferenceImage(null)
                }}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-sm transition-colors"
              >
                取消
              </button>
            </div>
          </div>
        ) : (
          /* 非编辑状态 */
          <div className="space-y-2">
            <div className="flex gap-2">
              {shot.status === 'draft' || shot.status === 'failed' ? (
                <button
                  onClick={handleGenerate}
                  disabled={generating}
                  className="flex-1 px-4 py-2 bg-purple-600 hover:bg-purple-700 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                >
                  {generating ? '生成中...' : '生成视频'}
                </button>
              ) : shot.status === 'queued' || shot.status === 'running' || shot.status === 'processing' ? (
                <button
                  onClick={onRefresh}
                  className="flex-1 px-4 py-2 bg-blue-600/50 hover:bg-blue-600/70 rounded-lg text-sm font-medium transition-colors"
                >
                  刷新状态
                </button>
              ) : null}

              <button
                onClick={() => setEditing(true)}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-sm transition-colors"
              >
                编辑
              </button>
            </div>

            {/* 插入按钮 - Ghost风格 */}
            {(shot.status === 'draft' || shot.status === 'failed') && (onInsertBefore || onInsertAfter) && (
              <div className="flex gap-2 pt-2 border-t border-white/5">
                {onInsertBefore && (
                  <button
                    onClick={() => onInsertBefore(shot.id)}
                    className="flex-1 flex items-center justify-center gap-1 px-3 py-2 text-gray-500 hover:text-purple-400 hover:bg-white/5 rounded-lg text-xs transition-all duration-200"
                    title="在此分镜前插入"
                  >
                    <ArrowLeftFromLine className="w-4 h-4" />
                    <span>前插</span>
                  </button>
                )}
                {onInsertAfter && (
                  <button
                    onClick={() => onInsertAfter(shot.id)}
                    className="flex-1 flex items-center justify-center gap-1 px-3 py-2 text-gray-500 hover:text-purple-400 hover:bg-white/5 rounded-lg text-xs transition-all duration-200"
                    title="在此分镜后插入"
                  >
                    <ArrowRightFromLine className="w-4 h-4" />
                    <span>后插</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
