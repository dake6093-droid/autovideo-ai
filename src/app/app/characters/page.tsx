'use client'

import { useEffect, useState, useRef } from 'react'
import { DndContext, PointerSensor, KeyboardSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, rectSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import AppNav from '@/components/AppNav'
import { GripVertical } from 'lucide-react'
import { usePollingWithBackoff } from '@/hooks/usePollingWithBackoff'
import { formatErrorMessage } from '@/lib/error-messages'

interface Character {
  id: string
  source_type: string
  source_video_url: string
  yunwu_face_images: string[]
  status: string
  selected_face_image_url?: string
  yunwu_task_id?: string
  created_at: string
  nickname?: string
  username?: string
  sort_index?: number
}

interface VideoTask {
  id: string
  yunwu_task_id?: string
  status: string
  prompt: string
}

export default function CharactersPage() {
  const [characters, setCharacters] = useState<Character[]>([])
  const [videos, setVideos] = useState<VideoTask[]>([])
  const [loading, setLoading] = useState(true)

  // 拖拽传感器
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  // 新建角色表单状态
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [createMethod, setCreateMethod] = useState<'upload' | 'task'>('upload')
  const [selectedVideoFile, setSelectedVideoFile] = useState<File | null>(null)
  const [fromTaskId, setFromTaskId] = useState('')
  const [showTaskDropdown, setShowTaskDropdown] = useState(false)
  const [uploadingVideo, setUploadingVideo] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [creating, setCreating] = useState(false)
  const [isDragging, setIsDragging] = useState(false)

  // 批量选择状态
  const [selectedCharacterIds, setSelectedCharacterIds] = useState<Set<string>>(new Set())
  const [isAllSelected, setIsAllSelected] = useState(false)

  // 视频预览状态
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string | null>(null)
  const [previewVideoLoading, setPreviewVideoLoading] = useState(false)
  const videoModalRef = useRef<HTMLDivElement>(null)

  // 昵称编辑状态
  const [editingNicknameId, setEditingNicknameId] = useState<string | null>(null)
  const [editingNicknameValue, setEditingNicknameValue] = useState('')
  const [savingNicknameId, setSavingNicknameId] = useState<string | null>(null)
  // 防止轮询打断输入
  const inputRef = useRef<HTMLInputElement>(null)
  // 中文输入法状态
  const [isComposing, setIsComposing] = useState(false)

  useEffect(() => {
    fetchData()
  }, [])

  // 使用指数退避轮询（3秒起始，最大30秒）
  usePollingWithBackoff<Character>({
    getPendingItems: () => characters,
    isPending: (c) => ['processing', 'submitting'].includes(c.status),
    pollItem: async (character) => {
      const res = await fetch(`/api/characters/${character.id}/status`)
      const data = await res.json()

      if (data.success && data.data) {
        setCharacters(prev => prev.map(c =>
          c.id === character.id
            ? {
                ...c,
                status: data.data.status,
                yunwu_task_id: data.data.yunwu_task_id || c.yunwu_task_id,
                selected_face_image_url: data.data.selected_face_image_url || c.selected_face_image_url,
                username: data.data.username || c.username,
              }
            : c
        ))
      }
    },
    onError: (character, err) => {
      console.error(`轮询角色 ${character.id} 状态失败:`, err)
    },
  })

  // 点击模态框外部关闭
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (videoModalRef.current && !videoModalRef.current.contains(event.target as Node)) {
        setPreviewVideoUrl(null)
      }
    }

    if (previewVideoUrl) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [previewVideoUrl])

  const fetchData = async () => {
    try {
      setLoading(true)
      const charsRes = await fetch('/api/characters')
      const charsData = await charsRes.json()

      if (charsData.success) {
        // 按 sort_index 排序角色
        const sortedCharacters = (charsData.data || []).sort((a: Character, b: Character) =>
          (a.sort_index || 0) - (b.sort_index || 0)
        )
        setCharacters(sortedCharacters)
      }

      const vidsRes = await fetch('/api/videos')
      const vidsData = await vidsRes.json()

      if (vidsData.success) {
        console.log('[前端] 原始视频任务数据:', vidsData.data)
        const filteredVideos = vidsData.data.filter((v: VideoTask) => v.yunwu_task_id && v.status === 'succeeded')
        console.log('[前端] 过滤后的视频任务:', filteredVideos)
        console.log('[前端] 过滤后的视频任务数量:', filteredVideos.length)

        // 打印每个视频任务的关键信息
        filteredVideos.forEach((v: VideoTask, index: number) => {
          console.log(`[前端] 视频 ${index + 1}:`, {
            id: v.id,
            yunwu_task_id: v.yunwu_task_id,
            status: v.status,
            prompt: v.prompt?.slice(0, 50)
          })
        })

        setVideos(filteredVideos)
      }
    } catch (err) {
      console.error('加载数据失败:', err)
    } finally {
      setLoading(false)
    }
  }

  // 拖拽事件处理函数
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)

    const files = e.dataTransfer.files
    if (files && files.length > 0) {
      const file = files[0]
      if (file.type.startsWith('video/')) {
        setSelectedVideoFile(file)
      } else {
        alert('请上传视频文件')
      }
    }
  }

  // 处理角色拖拽结束
  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event

    if (over && active.id !== over.id) {
      const oldIndex = characters.findIndex(c => c.id === active.id)
      const newIndex = characters.findIndex(c => c.id === over.id)

      // 乐观更新 UI
      const newCharacters = [...characters]
      const [removed] = newCharacters.splice(oldIndex, 1)
      newCharacters.splice(newIndex, 0, removed)
      setCharacters(newCharacters)

      // 调用 API 保存排序
      try {
        const res = await fetch('/api/characters/reorder', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ characterIds: newCharacters.map(c => c.id) }),
        })

        const data = await res.json()

        if (!data.success) {
          // 如果失败，恢复原来的顺序
          setCharacters(characters)
          alert(data.message || '保存排序失败')
        }
      } catch (err) {
        console.error('保存排序失败:', err)
        // 恢复原来的顺序
        setCharacters(characters)
        alert('保存排序失败，请稍后重试')
      }
    }
  }

  const handleCreateCharacter = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreating(true)
    setUploadProgress(0)

    try {
      let finalSourceUrl = ''
      let finalSourceType = createMethod === 'upload' ? 'video' : 'task'

      // 如果是上传视频方式，先上传到图床
      if (createMethod === 'upload' && selectedVideoFile) {
        console.log('[上传视频] 开始上传视频文件')
        setUploadingVideo(true)

        const formData = new FormData()
        formData.append('file', selectedVideoFile)

        try {
          const uploadResponse = await fetch('/api/upload/video', {
            method: 'POST',
            body: formData,
          })

          if (!uploadResponse.ok) {
            throw new Error(`上传失败 (${uploadResponse.status})`)
          }

          const uploadData = await uploadResponse.json()
          console.log('[上传视频] 上传成功:', uploadData)

          if (uploadData.success && uploadData.data?.url) {
            finalSourceUrl = uploadData.data.url
          } else {
            throw new Error('上传响应未返回URL')
          }
        } catch (uploadError: any) {
          console.error('[上传视频] 失败:', uploadError)
          alert(`视频上传失败: ${uploadError.message}`)
          setUploadingVideo(false)
          setCreating(false)
          return
        } finally {
          setUploadingVideo(false)
          setUploadProgress(100)
        }
      }

      // 格式化任务ID
      let finalTaskId = fromTaskId
      if (createMethod === 'task' && fromTaskId) {
        console.log('[前端] 原始 fromTaskId:', fromTaskId)
        console.log('[前端] fromTaskId 类型:', typeof fromTaskId)
        if (fromTaskId.includes(':')) {
          finalTaskId = fromTaskId.split(':').pop() || fromTaskId
        }
        console.log('[前端] 最终任务ID:', finalTaskId)

        // 验证任务ID格式（云雾任务ID应该是 video_xxx 或 task_xxx 格式）
        if (!finalTaskId.startsWith('video_') && !finalTaskId.startsWith('task_')) {
          console.error('[前端] 任务ID格式错误:', finalTaskId)
          alert('任务ID格式错误，请选择其他视频任务')
          setCreating(false)
          return
        }
      }

      const tempCharacterId = `temp_${Date.now()}`
      const optimisticCharacter: Character = {
        id: tempCharacterId,
        source_type: finalSourceType,
        source_video_url: finalSourceUrl || selectedVideoFile?.name || '',
        yunwu_face_images: [],
        status: 'processing',
        created_at: new Date().toISOString(),
      }

      // 立即添加到列表，显示处理中
      setCharacters(prev => [optimisticCharacter, ...prev])

      // 发起创建请求（立即返回，异步处理）
      const res = await fetch('/api/characters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_type: finalSourceType,
          source_video_url: finalSourceUrl,
          timestamps: { start: '1,3' },
          from_task_id: createMethod === 'task' ? finalTaskId : undefined,
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        // 处理各种错误状态
        throw new Error(data.message || `服务器错误 (${res.status})`)
      }

      if (data.success) {
        const newCharacterId = data.data.character_id
        console.log('[前端] 角色创建任务已提交，ID:', newCharacterId)

        // 移除临时乐观更新的记录
        setCharacters(prev => prev.filter(c => c.id !== tempCharacterId))

        // 添加真实的角色记录（状态为 processing，由轮询更新）
        const realCharacter: Character = {
          id: newCharacterId,
          source_type: finalSourceType,
          source_video_url: finalSourceUrl || selectedVideoFile?.name || '',
          yunwu_face_images: [],
          status: 'processing',
          created_at: new Date().toISOString(),
        }

        setCharacters(prev => [realCharacter, ...prev])
      } else {
        // 创建失败，移除临时记录
        setCharacters(prev => prev.filter(c => c.id !== tempCharacterId))
        alert(formatErrorMessage(data))
      }

      // 清空表单，允许继续创建
      setShowCreateForm(false)
      setSelectedVideoFile(null)
      setFromTaskId('')
      setCreateMethod('upload')
      setCreating(false)
    } catch (err) {
      console.error('[创建角色] 异常:', err)
      setCreating(false)
    }
  }

  const handleDeleteCharacter = async (id: string) => {
    console.log('[删除角色] 点击删除按钮, ID:', id)

    // 先从本地状态中移除角色（乐观更新）
    const deletedCharacter = characters.find(c => c.id === id)
    setCharacters(prev => prev.filter(c => c.id !== id))
    // 从选择中移除（如果已选）
    setSelectedCharacterIds(prev => {
      const newSet = new Set(prev)
      newSet.delete(id)
      return newSet
    })

    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 30000)

      const res = await fetch(`/api/characters/${id}`, {
        method: 'DELETE',
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${res.statusText}`)
      }

      const data = await res.json()

      if (!data.success) {
        // 删除失败，把角色加回来
        if (deletedCharacter) {
          setCharacters(prev => [...prev, deletedCharacter])
        }
        alert(formatErrorMessage(data))
      }
      // 删除成功，什么都不用做，角色已经从列表中移除了
    } catch (err: any) {
      console.error('删除角色失败:', err)
      // 删除失败，把角色加回来
      if (deletedCharacter) {
        setCharacters(prev => [...prev, deletedCharacter])
      }
      if (err.name === 'AbortError') {
        alert('删除超时，请稍后刷新页面查看结果')
      } else {
        alert('删除失败，请检查网络后重试')
      }
    }
    // 不需要 finally，因为我们不再使用 deletingCharacterId 状态
  }

  // 处理单个复选框选择
  const handleSelectCharacter = (id: string) => {
    setSelectedCharacterIds(prev => {
      const newSet = new Set(prev)
      if (newSet.has(id)) {
        newSet.delete(id)
      } else {
        newSet.add(id)
      }
      return newSet
    })
  }

  // 处理全选/取消全选
  const handleSelectAll = () => {
    if (isAllSelected) {
      // 取消全选
      setSelectedCharacterIds(new Set())
      setIsAllSelected(false)
    } else {
      // 全选
      const allIds = new Set(characters.map(c => c.id))
      setSelectedCharacterIds(allIds)
      setIsAllSelected(true)
    }
  }

  // 批量删除
  const handleBatchDelete = async () => {
    console.log('[批量删除] 点击按钮，已选中:', selectedCharacterIds.size, '个角色')

    if (selectedCharacterIds.size === 0) {
      alert('请先选择要删除的角色')
      return
    }

    const idsToDelete = Array.from(selectedCharacterIds)
    console.log('[批量删除] 准备删除:', idsToDelete)

    // 先从本地状态中移除这些角色（乐观更新）
    const deletedCharacters = characters.filter(c => selectedCharacterIds.has(c.id))
    setCharacters(prev => prev.filter(c => !selectedCharacterIds.has(c.id)))
    setSelectedCharacterIds(new Set())
    setIsAllSelected(false)

    // 批量发送删除请求
    const deletePromises = idsToDelete.map(id =>
      fetch(`/api/characters/${id}`, { method: 'DELETE' })
        .then(res => res.json())
    )

    try {
      const results = await Promise.allSettled(deletePromises)

      // 检查结果
      const failed: any[] = []
      results.forEach((result, index) => {
        if (result.status === 'rejected' || !result.value.success) {
          failed.push({
            id: idsToDelete[index],
            character: deletedCharacters[index],
            error: result.status === 'rejected' ? result.reason : result.value
          })
        }
      })

      if (failed.length > 0) {
        console.error('[批量删除] 部分失败:', failed)
        // 把失败的角色加回来
        const restoredCharacters = failed.map(f => f.character)
        setCharacters(prev => [...prev, ...restoredCharacters])
        alert(`成功删除 ${idsToDelete.length - failed.length} 个角色，${failed.length} 个删除失败`)
      } else {
        console.log('[批量删除] 全部成功:', idsToDelete.length)
        // 可选：显示成功提示
      }
    } catch (err) {
      console.error('[批量删除] 异常:', err)
      // 把所有删除的角色加回来
      setCharacters(prev => [...prev, ...deletedCharacters])
      alert('批量删除失败，请检查网络后重试')
    }
  }

  const handleCopyUsername = async (username: string) => {
    try {
      await navigator.clipboard.writeText(`@${username}`)
      alert('已复制: @' + username)
    } catch (err) {
      console.error('[复制] 失败:', err)
      // 降级方案：使用传统方法
      const textArea = document.createElement('textarea')
      textArea.value = `@${username}`
      textArea.style.position = 'fixed'
      textArea.style.opacity = '0'
      document.body.appendChild(textArea)
      textArea.select()
      try {
        document.execCommand('copy')
        alert('已复制: @' + username)
      } catch (e) {
        alert('复制失败，请手动复制')
      }
      document.body.removeChild(textArea)
    }
  }

  const handlePreviewVideo = async (character: Character) => {
    // 不再跳转，只显示缩略图
    // 预览功能已移除
  }

  const handleStartEditNickname = (character: Character) => {
    setEditingNicknameId(character.id)
    setEditingNicknameValue(character.nickname || '')
  }

  const handleSaveNickname = async (characterId: string) => {
    const newNickname = editingNicknameValue.trim()

    // 如果昵称没有变化，直接退出编辑模式
    const character = characters.find(c => c.id === characterId)
    if (character?.nickname === newNickname) {
      setEditingNicknameId(null)
      return
    }

    if (!newNickname) {
      alert('昵称不能为空')
      return
    }

    setSavingNicknameId(characterId)

    try {
      const res = await fetch(`/api/characters/${characterId}/nickname`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: newNickname }),
      })

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`)
      }

      const data = await res.json()

      if (data.success) {
        setCharacters(prev => prev.map(c =>
          c.id === characterId
            ? { ...c, nickname: newNickname }
            : c
        ))
        setEditingNicknameId(null)
      } else {
        alert(formatErrorMessage(data))
      }
    } catch (err: any) {
      console.error('[保存昵称] 失败:', err)
      alert('保存失败，请检查网络后重试')
    } finally {
      setSavingNicknameId(null)
    }
  }

  const handleCancelEditNickname = () => {
    setEditingNicknameId(null)
    setEditingNicknameValue('')
  }

  // 导出CSV
  const handleExportCSV = () => {
    if (characters.length === 0) {
      alert('没有可导出的角色')
      return
    }

    // CSV 表头
    const headers = ['昵称', '用户名', '预览角色', '创建时间', '状态']

    // 构建CSV数据
    const rows = characters.map(character => [
      character.nickname || '未命名',
      character.username ? `@${character.username}` : '',
      character.selected_face_image_url || '',
      new Date(character.created_at).toLocaleString(),
      getStatusText(character.status),
    ])

    // 组合表头和数据
    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(',')), // 用引号包裹每个字段，处理逗号和换行
    ].join('\n')

    // 添加 BOM 以支持 Excel 正确显示中文
    const BOM = '\uFEFF'
    const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' })

    // 创建下载链接
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `角色列表_${new Date().toISOString().slice(0, 10)}.csv`

    // 触发下载
    document.body.appendChild(link)
    link.click()

    // 清理
    document.body.removeChild(link)
    URL.revokeObjectURL(url)

    console.log('[导出CSV] 成功导出', characters.length, '个角色')
  }

  // 处理输入框失焦事件
  const handleNicknameBlur = (characterId: string) => {
    // 如果正在保存或正在使用输入法，不处理失焦事件
    if (savingNicknameId === characterId || isComposing) return
    // 自动保存
    handleSaveNickname(characterId)
  }

  const getStatusText = (status: string) => {
    const statusMap: Record<string, string> = {
      submitting: '提交中',
      processing: '处理中',
      completed: '已完成',
      failed: '失败',
    }
    return statusMap[status] || status
  }

  const getStatusBadge = (status: string) => {
    const badgeMap: Record<string, string> = {
      submitting: 'status-badge-default',
      processing: 'status-badge-processing',
      completed: 'status-badge-success',
      failed: 'status-badge-error',
    }
    return badgeMap[status] || 'status-badge-default'
  }

  // SortableCharacter 组件包装器
  function SortableCharacter({ character, index }: { character: Character; index: number }) {
    const {
      attributes,
      listeners,
      setNodeRef,
      transform,
      transition,
      isDragging,
    } = useSortable({ id: character.id })

    const style = {
      transform: CSS.Transform.toString(transform),
      transition,
    }

    return (
      <div ref={setNodeRef} style={style}>
        <CharacterCard
          character={character}
          index={index}
          isDragging={isDragging}
          dragHandleProps={{ ...attributes, ...listeners }}
        />
      </div>
    )
  }

  // 角色卡片组件
  function CharacterCard({
    character,
    index,
    isDragging,
    dragHandleProps
  }: {
    character: Character
    index: number
    isDragging?: boolean
    dragHandleProps?: any
  }) {
    return (
      <div
        className={`group relative rounded-2xl overflow-hidden transition-all duration-500 ${
          selectedCharacterIds.has(character.id)
            ? 'ring-2 ring-purple-500 shadow-lg shadow-purple-500/30'
            : 'glass-card hover:shadow-glow-lg hover:-translate-y-2 hover:scale-[1.02]'
        } ${isDragging ? 'opacity-50' : ''}`}
      >
        {/* 选择复选框 */}
        <div className="absolute top-4 left-4 z-20">
          <div className="relative">
            <input
              type="checkbox"
              checked={selectedCharacterIds.has(character.id)}
              onChange={() => handleSelectCharacter(character.id)}
              className="peer w-5 h-5 appearance-none cursor-pointer rounded bg-white/10 border border-white/20 checked:bg-purple-500 checked:border-purple-500 transition-all duration-200"
            />
            <svg className="absolute top-0.5 left-0.5 w-4 h-4 text-white pointer-events-none opacity-0 peer-checked:opacity-100 transition-opacity" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
        </div>

        {/* 拖拽手柄 */}
        {dragHandleProps && (
          <button
            {...dragHandleProps}
            className="absolute top-4 left-14 z-20 cursor-grab active:cursor-grabbing text-gray-500 hover:text-gray-300 transition-colors p-1 rounded hover:bg-white/10"
            title="拖拽排序"
          >
            <GripVertical className="w-4 h-4" />
          </button>
        )}

        {/* 删除按钮 - 红色垃圾桶图标，只在 hover 时显示 */}
        <button
          onClick={() => {
            if (confirm('确定要删除这个角色吗？此操作不可恢复。')) {
              handleDeleteCharacter(character.id)
            }
          }}
          className="absolute top-4 right-4 z-30 w-9 h-9 flex items-center justify-center bg-black/60 hover:bg-red-600/90 backdrop-blur-sm rounded-xl opacity-0 group-hover:opacity-100 transition-all duration-300 hover:scale-110 shadow-lg"
          title="删除角色"
        >
          <svg className="w-4.5 h-4.5 text-white/90 hover:text-white transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>

        {/* 主图片区域 */}
        <div className="relative aspect-[4/5] overflow-hidden bg-gradient-to-br from-violet-900/20 to-cyan-900/20">
          {character.selected_face_image_url ? (
            <img
              src={character.selected_face_image_url}
              alt={character.nickname || '角色预览'}
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <div className="text-center">
                <svg className="w-16 h-16 mx-auto mb-3 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                <p className="text-sm text-slate-500">处理中...</p>
              </div>
            </div>
          )}

          {/* 电影级底部黑色渐变遮罩 - 确保文字清晰可见 */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent pointer-events-none" />

          {/* 顶部信息胶囊 */}
          <div className="absolute top-4 right-4 z-20 flex flex-col items-end gap-2">
            {/* 状态胶囊 */}
            <span className={`status-badge ${getStatusBadge(character.status)} backdrop-blur-md`}>
              {getStatusText(character.status)}
            </span>
            {/* 编号胶囊 */}
            <span className="px-3 py-1 bg-white/10 backdrop-blur-md rounded-full text-xs font-mono text-white/90 border border-white/20">
              #{index + 1}
            </span>
          </div>

          {/* 底部信息区域 */}
          <div className="absolute bottom-0 left-0 right-0 p-4 z-10">
            {/* 昵称编辑 */}
            {editingNicknameId === character.id ? (
              <input
                key={character.id}
                ref={inputRef}
                type="text"
                value={editingNicknameValue}
                onChange={(e) => setEditingNicknameValue(e.target.value)}
                onCompositionStart={() => setIsComposing(true)}
                onCompositionEnd={() => setIsComposing(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isComposing) {
                    handleSaveNickname(character.id)
                  } else if (e.key === 'Escape') {
                    handleCancelEditNickname()
                  }
                }}
                onBlur={() => handleNicknameBlur(character.id)}
                disabled={savingNicknameId === character.id}
                className="w-full px-3 py-2 text-sm bg-black/60 backdrop-blur-md border border-violet-500/50 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500 text-white font-medium mb-2"
                placeholder="输入昵称..."
                autoFocus
              />
            ) : (
              <div
                onClick={() => handleStartEditNickname(character)}
                className="mb-2 cursor-pointer group/nickname"
              >
                <h3 className="text-xl font-bold text-white mb-1 group-hover/nickname:text-violet-300 transition-colors">
                  {character.nickname || '未命名'}
                </h3>
                <p className="text-xs text-white/50 flex items-center gap-1">
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                  点击编辑昵称
                </p>
              </div>
            )}

            {/* 用户名胶囊 */}
            {character.username && (
              <button
                onClick={() => handleCopyUsername(character.username!)}
                className="inline-flex items-center gap-2 px-3 py-1.5 bg-white/10 hover:bg-white/20 backdrop-blur-md rounded-full text-xs font-mono text-violet-300 border border-white/20 transition-all mb-3"
                title="点击复制用户名"
              >
                <span>@{character.username}</span>
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              </button>
            )}

            {/* 创建时间 */}
            <p className="text-xs text-white/40 mt-3 data-mono">
              {new Date(character.created_at).toLocaleString()}
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#030305] text-slate-300">
      {/* 背景光效层 */}
      <div className="ambient-glow" />
      <div className="ambient-glow-extra" />

      {/* 导航栏 */}
      <AppNav activePage="characters" />

      {/* 主内容 */}
      <main className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* 页面标题和新增按钮 */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold text-white mb-2">角色管理</h1>
            <p className="text-slate-400 text-sm">创建和管理AI视频生成角色</p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => {
                setShowCreateForm(true)
                setCreateMethod('upload')
              }}
              className="btn-primary inline-flex items-center justify-center"
            >
              <svg className="w-5 h-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              新增角色
            </button>
            <button
              onClick={handleBatchDelete}
              disabled={selectedCharacterIds.size === 0}
              className="btn-primary inline-flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed bg-red-600 hover:bg-red-700"
            >
              <svg className="w-5 h-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
              批量删除 {selectedCharacterIds.size > 0 && `(${selectedCharacterIds.size})`}
            </button>
            <button
              onClick={handleExportCSV}
              disabled={characters.length === 0}
              className="btn-primary inline-flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <svg className="w-5 h-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              一键导出
            </button>
          </div>
        </div>

        {/* 创建角色表单 */}
        {showCreateForm && (
          <div className="glass-card p-6 mb-8">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-semibold text-white">创建新角色</h2>
              <button
                onClick={() => {
                  setShowCreateForm(false)
                  setSelectedVideoFile(null)
                  setFromTaskId('')
                  setCreateMethod('upload')
                }}
                className="text-slate-400 hover:text-white transition-colors"
              >
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* 选择创建方式 */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-slate-300 mb-3">
                创建方式
              </label>
              <div className="flex gap-4">
                <label className="flex items-center gap-3 px-4 py-3 rounded-lg border border-white/5 bg-white/5 cursor-pointer hover:bg-white/10 transition-all has-[:checked]:border-violet-500/50 has-[:checked]:bg-violet-600/10">
                  <input
                    type="radio"
                    name="createMethod"
                    value="upload"
                    checked={createMethod === 'upload'}
                    onChange={() => setCreateMethod('upload')}
                    disabled={creating}
                    className="w-4 h-4 text-violet-600 focus:ring-violet-500 focus:ring-offset-0 bg-slate-800 border-slate-600"
                  />
                  <span className="text-sm">上传视频</span>
                </label>
                <label className="flex items-center gap-3 px-4 py-3 rounded-lg border border-white/5 bg-white/5 cursor-pointer hover:bg-white/10 transition-all has-[:checked]:border-violet-500/50 has-[:checked]:bg-violet-600/10">
                  <input
                    type="radio"
                    name="createMethod"
                    value="task"
                    checked={createMethod === 'task'}
                    onChange={() => setCreateMethod('task')}
                    disabled={creating}
                    className="w-4 h-4 text-violet-600 focus:ring-violet-500 focus:ring-offset-0 bg-slate-800 border-slate-600"
                  />
                  <span className="text-sm">使用已有视频任务</span>
                </label>
              </div>
            </div>

            <form onSubmit={handleCreateCharacter} className="space-y-6">
              {/* 上传视频方式 */}
              {createMethod === 'upload' && (
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2">
                    选择视频文件 <span className="text-red-400">*</span>
                  </label>

                  {/* 上传进度提示 */}
                  {uploadingVideo && (
                    <div className="mb-4 p-4 bg-violet-500/10 border border-violet-500/30 rounded-lg">
                      <div className="flex items-center gap-3">
                        <svg className="animate-spin h-5 w-5 text-violet-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        <div className="flex-1">
                          <p className="text-sm text-violet-300 font-medium">正在上传视频...</p>
                          <div className="mt-2 h-2 bg-slate-700 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-violet-500 transition-all duration-300"
                              style={{ width: `${uploadProgress}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 文件选择 - 支持 Drag & Drop */}
                  <div
                    className={`flex flex-col items-center justify-center w-full h-40 px-4 py-8 border-2 border-dashed rounded-lg transition-all ${
                      isDragging
                        ? 'border-violet-500 bg-violet-600/20 scale-[1.02]'
                        : selectedVideoFile
                        ? 'border-violet-500/50 bg-violet-600/10'
                        : 'border-white/20 bg-white/5 hover:bg-white/10 hover:border-violet-500/50 hover:border-solid'
                    }`}
                    onDragEnter={handleDragEnter}
                    onDragLeave={handleDragLeave}
                    onDragOver={handleDragOver}
                    onDrop={handleDrop}
                  >
                    <label className="flex flex-col items-center justify-center w-full h-full cursor-pointer">
                      <input
                        type="file"
                        accept="video/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0]
                          if (file) {
                            setSelectedVideoFile(file)
                          }
                        }}
                        disabled={creating || uploadingVideo}
                        className="hidden"
                      />
                      <svg className={`w-10 h-10 mb-3 transition-colors ${isDragging ? 'text-violet-400 scale-110' : 'text-slate-400'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                      </svg>
                      {selectedVideoFile ? (
                        <div className="text-center">
                          <p className="text-sm text-white font-medium">{selectedVideoFile.name}</p>
                          <p className="text-xs text-slate-400 mt-1">{(selectedVideoFile.size / 1024 / 1024).toFixed(2)} MB</p>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault()
                              setSelectedVideoFile(null)
                              const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
                              if (fileInput) fileInput.value = ''
                            }}
                            className="mt-2 text-xs text-red-400 hover:text-red-300"
                          >
                            移除文件
                          </button>
                        </div>
                      ) : (
                        <p className={`text-sm text-center ${isDragging ? 'text-violet-300 font-medium' : 'text-slate-400'}`}>
                          {isDragging ? '🎯 松手即可上传' : '点击选择或拖拽视频文件到这里'}
                        </p>
                      )}
                    </label>
                  </div>

                  <p className="text-xs text-slate-500 mt-2">
                    支持常见视频格式（MP4、MOV、AVI等）。系统将自动使用视频前3秒（第1-3秒）创建角色。
                  </p>
                </div>
              )}

              {/* 使用任务ID方式 */}
              {createMethod === 'task' && (
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2">
                    选择视频任务 <span className="text-red-400">*</span>
                  </label>
                  {/* 自定义下拉框 - 暗黑风格 */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowTaskDropdown(!showTaskDropdown)}
                      disabled={creating}
                      className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent disabled:opacity-50 text-left text-white hover:border-white/20 transition-all flex items-center justify-between"
                    >
                      <span className={fromTaskId ? 'text-white' : 'text-slate-500'}>
                        {fromTaskId
                          ? (videos.find(v => v.yunwu_task_id === fromTaskId)?.prompt.slice(0, 50) || '选择的任务') + '...'
                          : '请选择视频任务'
                        }
                      </span>
                      <svg
                        className={`w-5 h-5 text-slate-400 transition-transform ${showTaskDropdown ? 'rotate-180' : ''}`}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>

                    {showTaskDropdown && (
                      <div className="absolute z-50 w-full mt-2 bg-[#1A1A1A] border border-white/10 rounded-lg shadow-2xl max-h-64 overflow-y-auto">
                        {videos.length === 0 ? (
                          <div className="px-4 py-3 text-sm text-slate-500">
                            还没有可用视频任务
                          </div>
                        ) : (
                          <div className="py-1">
                            {videos.map((video) => (
                              <button
                                key={video.id}
                                type="button"
                                onClick={() => {
                                  setFromTaskId(video.yunwu_task_id || '')
                                  setShowTaskDropdown(false)
                                }}
                                disabled={!video.yunwu_task_id}
                                className={`w-full px-4 py-3 text-left transition-all ${
                                  fromTaskId === video.yunwu_task_id
                                    ? 'bg-purple-500/20 text-violet-300'
                                    : 'text-slate-300 hover:bg-purple-500/10 hover:text-white'
                                } ${!video.yunwu_task_id ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                              >
                                <div className="text-sm truncate">
                                  {video.prompt.slice(0, 60)}{video.prompt.length > 60 ? '...' : ''}
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5">
                                  ID: {video.yunwu_task_id?.slice(0, 8) || '无云雾ID'}...
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-2">
                    只显示已成功生成的视频任务。系统将自动使用视频前3秒创建角色。
                  </p>
                </div>
              )}

              {/* 提示信息 */}
              <div className="glass-card p-4 border-l-4 border-l-violet-500">
                <div className="flex items-start gap-3">
                  <svg className="w-5 h-5 text-violet-400 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <div>
                    <p className="text-sm text-slate-300">
                      系统将自动提取视频前3秒（第1-3秒）用于角色训练。点击创建后，任务会立即显示在下方列表中，您可以继续创建下一个角色。
                    </p>
                  </div>
                </div>
              </div>

              {/* 操作按钮 */}
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(false)
                    setSelectedVideoFile(null)
                    setFromTaskId('')
                  }}
                  disabled={creating || uploadingVideo}
                  className="px-6 py-2.5 rounded-lg border border-white/10 text-slate-300 hover:bg-white/5 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={creating || uploadingVideo || (createMethod === 'upload' && !selectedVideoFile) || (createMethod === 'task' && !fromTaskId)}
                  className="btn-primary px-8 inline-flex items-center justify-center gap-2"
                >
                  {(creating || uploadingVideo) && (
                    <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                  )}
                  {creating ? '创建中...' : uploadingVideo ? '上传中...' : '创建角色'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* 角色列表 Bento Grid */}
        {loading ? (
          <div className="text-center py-20 text-slate-400">加载中...</div>
        ) : characters.length === 0 ? (
          <div className="text-center py-20 glass-card">
            <svg className="w-16 h-16 mx-auto mb-4 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
            <p className="text-slate-400 mb-2">还没有角色</p>
            <p className="text-sm text-slate-500">点击上方按钮创建第一个角色吧！</p>
          </div>
        ) : (
          <>
            {/* 全选和批量操作栏 */}
            <div className="flex items-center justify-between mb-6 px-2">
              <label className="flex items-center gap-3 cursor-pointer group">
                <div className="relative">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={handleSelectAll}
                    className="peer w-5 h-5 appearance-none cursor-pointer rounded bg-white/10 border border-white/20 checked:bg-purple-500 checked:border-purple-500 transition-all duration-200"
                  />
                  <svg className="absolute top-0.5 left-0.5 w-4 h-4 text-white pointer-events-none opacity-0 peer-checked:opacity-100 transition-opacity" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <span className="text-sm text-slate-400 group-hover:text-slate-300 transition-colors">
                  全选 ({selectedCharacterIds.size}/{characters.length})
                </span>
              </label>
            </div>

            {/* Bento Grid 卡片布局 - 支持拖拽排序 */}
            <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
              <SortableContext items={characters.map(c => c.id)} strategy={rectSortingStrategy}>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                  {characters.map((character, index) => (
                    <SortableCharacter key={character.id} character={character} index={index} />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          </>
        )}
      </main>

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
