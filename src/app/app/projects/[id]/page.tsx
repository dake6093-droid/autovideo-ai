'use client'

import { useEffect, useState, use } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import AppNav from '@/components/AppNav'
import ShotCard from '@/components/ShotCard'
import BatchImportModal from '@/components/BatchImportModal'
import ExportModal from '@/components/ExportModal'
import ProjectPlayer from '@/components/ProjectPlayer'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  rectSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Download, Play } from 'lucide-react'

interface Project {
  id: string
  name: string
  description: string | null
  total_shots: number
  completed_shots: number
  failed_shots: number
  total_cost_credits: number
  created_at: string
  updated_at: string
}

interface Shot {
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

interface Character {
  id: string
  nickname?: string
  username?: string
  status: string
  selected_face_image_url?: string
  yunwu_face_images?: string[]
}

export default function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter()
  const { id } = use(params)
  const [project, setProject] = useState<Project | null>(null)
  const [shots, setShots] = useState<Shot[]>([])
  const [characters, setCharacters] = useState<Character[]>([])
  const [loading, setLoading] = useState(true)
  const [showImportModal, setShowImportModal] = useState(false)
  const [showInsertModal, setShowInsertModal] = useState(false)
  const [showExportModal, setShowExportModal] = useState(false)
  const [showPlayer, setShowPlayer] = useState(false)
  const [insertPosition, setInsertPosition] = useState<{ shotId: string; before: boolean } | null>(null)
  const [selectedShots, setSelectedShots] = useState<Set<string>>(new Set())
  const [batchGenerating, setBatchGenerating] = useState(false)
  const [batchDeleting, setBatchDeleting] = useState(false)

  // 加载项目详情
  useEffect(() => {
    loadProjectDetail()
    loadCharacters()
  }, [id])

  // 轮询分镜状态
  useEffect(() => {
    const interval = setInterval(async () => {
      // 检查是否有正在生成的分镜
      const processingShots = shots.filter(s =>
        s.status === 'queued' || s.status === 'running' || s.status === 'processing'
      )

      if (processingShots.length === 0) return

      // 轮询每个分镜的状态
      for (const shot of processingShots) {
        if (shot.last_task_id) {
          try {
            const res = await fetch(`/api/videos/${shot.last_task_id}/status`)
            const data = await res.json()

            if (data.success && data.data) {
              // 更新分镜状态和进度
              setShots(prev => prev.map(s => {
                if (s.id === shot.id) {
                  return {
                    ...s,
                    status: data.data.status,
                    result_video_url: data.data.result_video_url || data.data.video_url || s.result_video_url,
                    error_message: data.data.error_message || s.error_message,
                    progress: data.data.progress ?? s.progress ?? 0,
                  }
                }
                return s
              }))
            }
          } catch (error) {
            console.error('Failed to poll shot status:', error)
          }
        }
      }
    }, 3000) // 每 3 秒轮询一次

    return () => clearInterval(interval)
  }, [shots])

  const loadProjectDetail = async () => {
    try {
      const res = await fetch(`/api/projects/${id}`)
      const data = await res.json()

      if (data.success) {
        setProject(data.data.project)
        setShots(data.data.shots || [])
      } else if (data.error === 'NOT_FOUND') {
        router.push('/app/projects')
      }
    } catch (error) {
      console.error('Failed to load project:', error)
    } finally {
      setLoading(false)
    }
  }

  const loadCharacters = async () => {
    try {
      const res = await fetch('/api/characters')
      const data = await res.json()

      if (data.success) {
        setCharacters(data.data || [])
      }
    } catch (error) {
      console.error('Failed to load characters:', error)
    }
  }

  const handleBatchImport = async (prompts: string[], defaultDuration: number, defaultAspectRatio: string) => {
    try {
      const res = await fetch(`/api/projects/${id}/shots`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompts,
          defaultDuration,
          defaultAspectRatio,
        }),
      })

      const data = await res.json()

      if (data.success) {
        // 重新加载项目详情
        await loadProjectDetail()
        alert(data.message)
      } else {
        throw new Error(data.message || '导入失败')
      }
    } catch (error) {
      console.error('Failed to import shots:', error)
      throw error
    }
  }

  const handleInsertBefore = (shotId: string) => {
    setInsertPosition({ shotId, before: true })
    setShowInsertModal(true)
  }

  const handleInsertAfter = (shotId: string) => {
    setInsertPosition({ shotId, before: false })
    setShowInsertModal(true)
  }

  const handleInsert = async (prompts: string[], defaultDuration: number, defaultAspectRatio: string) => {
    if (!insertPosition) return

    try {
      const res = await fetch(`/api/projects/${id}/shots`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompts,
          defaultDuration,
          defaultAspectRatio,
          [insertPosition.before ? 'insertBeforeShotId' : 'insertAfterShotId']: insertPosition.shotId,
        }),
      })

      const data = await res.json()

      if (data.success) {
        // 重新加载项目详情
        await loadProjectDetail()
        alert(data.message)
        setShowInsertModal(false)
        setInsertPosition(null)
      } else {
        throw new Error(data.message || '插入失败')
      }
    } catch (error) {
      console.error('Failed to insert shots:', error)
      throw error
    }
  }

  const handleUpdateShot = async (shotId: string, shotData: any) => {
    try {
      const res = await fetch(`/api/projects/${id}/shots/${shotId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(shotData),
      })

      const data = await res.json()

      if (data.success) {
        // 更新本地状态
        setShots(prev => prev.map(s => (s.id === shotId ? { ...s, ...data.data } : s)))
      } else {
        throw new Error(data.message || '更新失败')
      }
    } catch (error) {
      console.error('Failed to update shot:', error)
      throw error
    }
  }

  const handleGenerateShot = async (shotId: string) => {
    try {
      const res = await fetch(`/api/projects/${id}/shots/${shotId}`, {
        method: 'POST',
      })

      const data = await res.json()

      if (data.success) {
        // 更新本地状态
        setShots(prev => prev.map(s => {
          if (s.id === shotId) {
            return {
              ...s,
              last_task_id: data.data.task_id,
              status: 'queued',
              cost_credits: data.data.cost_credits,
            }
          }
          return s
        }))
      } else {
        throw new Error(data.message || '生成失败')
      }
    } catch (error) {
      console.error('Failed to generate shot:', error)
      throw error
    }
  }

  const handleBatchGenerate = async () => {
    if (selectedShots.size === 0) {
      alert('请先选择要生成的分镜')
      return
    }

    setBatchGenerating(true)
    try {
      const res = await fetch(`/api/projects/${id}/shots/batch-generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shot_ids: Array.from(selectedShots),
        }),
      })

      const data = await res.json()

      if (data.success) {
        // 清空选择
        setSelectedShots(new Set())
        // 重新加载项目详情
        await loadProjectDetail()
        alert(data.message)
      } else {
        throw new Error(data.message || '批量生成失败')
      }
    } catch (error) {
      console.error('Failed to batch generate:', error)
      alert(error instanceof Error ? error.message : '批量生成失败')
    } finally {
      setBatchGenerating(false)
    }
  }

  const handleBatchDelete = async () => {
    if (selectedShots.size === 0) {
      alert('请先选择要删除的分镜')
      return
    }

    if (!confirm(`确定要删除选中的 ${selectedShots.size} 个分镜吗？此操作不可恢复。`)) {
      return
    }

    setBatchDeleting(true)
    try {
      const res = await fetch(`/api/projects/${id}/shots/batch-delete`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shot_ids: Array.from(selectedShots),
        }),
      })

      const data = await res.json()

      if (data.success) {
        // 清空选择
        setSelectedShots(new Set())
        // 重新加载项目详情
        await loadProjectDetail()
        alert(data.message)
      } else {
        throw new Error(data.message || '批量删除失败')
      }
    } catch (error) {
      console.error('Failed to batch delete:', error)
      alert(error instanceof Error ? error.message : '批量删除失败')
    } finally {
      setBatchDeleting(false)
    }
  }

  const handleSyncShots = async () => {
    try {
      const res = await fetch(`/api/projects/${id}/sync-shots`, {
        method: 'POST',
      })

      const data = await res.json()

      if (data.success) {
        // 重新加载项目详情
        await loadProjectDetail()
        alert(data.message)
      } else {
        throw new Error(data.message || '同步失败')
      }
    } catch (error) {
      console.error('Failed to sync shots:', error)
      alert(error instanceof Error ? error.message : '同步失败')
    }
  }

  const toggleShotSelection = (shotId: string) => {
    setSelectedShots(prev => {
      const newSet = new Set(prev)
      if (newSet.has(shotId)) {
        newSet.delete(shotId)
      } else {
        newSet.add(shotId)
      }
      return newSet
    })
  }

  const selectAllDraftShots = () => {
    const draftShots = shots.filter(s => s.status === 'draft' || s.status === 'failed')
    const newSet = new Set(draftShots.map(s => s.id))
    setSelectedShots(newSet)
  }

  const clearSelection = () => {
    setSelectedShots(new Set())
  }

  // 拖拽传感器配置
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  // 处理拖拽结束
  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event

    if (over && active.id !== over.id) {
      // 找到旧的索引和新索引
      const oldIndex = shots.findIndex(s => s.id === active.id)
      const newIndex = shots.findIndex(s => s.id === over?.id)

      if (oldIndex !== -1 && newIndex !== -1) {
        // 乐观更新UI
        const newShots = arrayMove(shots, oldIndex, newIndex)
        setShots(newShots)

        // 调用API更新排序
        try {
          const res = await fetch(`/api/projects/${id}/shots/reorder`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              shotIds: newShots.map(s => s.id),
            }),
          })

          const data = await res.json()

          if (!data.success) {
            // 如果失败，恢复原状
            setShots(shots)
            alert(data.message || '排序更新失败')
          }
        } catch (error) {
          console.error('Failed to reorder shots:', error)
          // 恢复原状
          setShots(shots)
          alert('排序更新失败')
        }
      }
    }
  }

  const getProgressPercentage = () => {
    if (!project || project.total_shots === 0) return 0
    return Math.round((project.completed_shots / project.total_shots) * 100)
  }

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  if (loading) {
    return (
      <>
        <AppNav activePage="projects" />
        <div className="min-h-screen pt-20 flex items-center justify-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500"></div>
        </div>
      </>
    )
  }

  if (!project) {
    return null
  }

  return (
    <>
      <AppNav activePage="projects" />

      <div className="min-h-screen pt-20 pb-12 px-4 sm:px-6 lg:px-8">
        {/* 背景光效 */}
        <div className="ambient-glow"></div>
        <div className="ambient-glow-extra"></div>

        <div className="relative z-10 max-w-7xl mx-auto">
          {/* 返回链接 */}
          <Link
            href="/app/projects"
            className="inline-flex items-center text-gray-400 hover:text-white transition-colors mb-6"
          >
            <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            返回项目列表
          </Link>

          {/* 项目标题 */}
          <div className="mb-8">
            <h1 className="text-3xl font-bold mb-2">{project.name}</h1>
            {project.description && (
              <p className="text-gray-400 mb-4">{project.description}</p>
            )}

            {/* 进度条 */}
            <div className="bg-white/5 rounded-xl p-4 border border-white/10">
              <div className="flex justify-between text-sm mb-2">
                <span className="text-gray-400">
                  {project.completed_shots}/{project.total_shots} 个分镜已完成
                </span>
                <div className="flex items-center gap-3">
                  <button
                    onClick={handleSyncShots}
                    className="text-xs text-purple-400 hover:text-purple-300 transition-colors"
                    title="同步分镜状态"
                  >
                    🔄 同步状态
                  </button>
                  <span className="text-purple-400">{getProgressPercentage()}%</span>
                </div>
              </div>
              <div className="h-3 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-purple-500 to-cyan-500 transition-all duration-300"
                  style={{ width: `${getProgressPercentage()}%` }}
                />
              </div>

              {/* 统计信息 */}
              <div className="flex gap-6 mt-4 text-sm">
                <span className="text-gray-400">
                  创建于 {formatDate(project.created_at)}
                </span>
                {project.failed_shots > 0 && (
                  <span className="text-red-400">
                    {project.failed_shots} 个失败
                  </span>
                )}
                {project.total_cost_credits > 0 && (
                  <span className="text-yellow-400">
                    消耗 {project.total_cost_credits} 积分
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* 操作栏 */}
          <div className="flex flex-wrap gap-3 mb-6">
            <button
              onClick={() => setShowImportModal(true)}
              className="btn-primary"
            >
              <span className="text-lg mr-2">+</span>
              批量导入分镜
            </button>

            {shots.length > 0 && shots.some(s => s.status === 'succeeded' && s.result_video_url) && (
              <>
                <button
                  onClick={() => setShowPlayer(true)}
                  className="px-6 py-3 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 rounded-xl font-medium transition-all flex items-center gap-2"
                >
                  <Play className="w-4 h-4" />
                  播放全片
                </button>

                <button
                  onClick={() => setShowExportModal(true)}
                  className="px-6 py-3 bg-green-600 hover:bg-green-700 rounded-xl font-medium transition-all flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  导出项目
                </button>
              </>
            )}

            {selectedShots.size > 0 && (
              <>
                <button
                  onClick={handleBatchGenerate}
                  disabled={batchGenerating}
                  className="px-6 py-3 bg-purple-600 hover:bg-purple-700 rounded-xl font-medium transition-all disabled:opacity-50"
                >
                  {batchGenerating ? '生成中...' : `生成 ${selectedShots.size} 个分镜`}
                </button>

                <button
                  onClick={handleBatchDelete}
                  disabled={batchDeleting}
                  className="px-6 py-3 bg-red-600 hover:bg-red-700 rounded-xl font-medium transition-all disabled:opacity-50"
                >
                  {batchDeleting ? '删除中...' : `删除 ${selectedShots.size} 个分镜`}
                </button>

                <button
                  onClick={clearSelection}
                  className="px-6 py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl font-medium transition-all"
                >
                  取消选择
                </button>
              </>
            )}

            {shots.filter(s => s.status === 'draft' || s.status === 'failed').length > 0 && selectedShots.size === 0 && (
              <button
                onClick={selectAllDraftShots}
                className="px-6 py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl font-medium transition-all"
              >
                全选草稿分镜
              </button>
            )}
          </div>

          {/* 分镜列表 */}
          {shots.length === 0 ? (
            /* 空状态 */
            <div className="text-center py-16 bg-white/5 rounded-2xl border border-white/10">
              <div className="text-6xl mb-4">🎬</div>
              <h3 className="text-xl font-semibold mb-2">还没有分镜</h3>
              <p className="text-gray-400 mb-2">导入提示词开始批量创作</p>
              <p className="text-sm text-gray-500 mb-6">试着输入第一句台词吧</p>
              <button
                onClick={() => setShowImportModal(true)}
                className="btn-primary"
              >
                批量导入分镜
              </button>
            </div>
          ) : (
            /* 分镜网格 - 使用拖拽排序 */
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={shots.map(s => s.id)}
                strategy={rectSortingStrategy}
              >
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {shots.map((shot, index) => (
                    <div key={shot.id} className="relative">
                      {/* 选择复选框 - 放在右上角，避免与左侧拖拽手柄冲突 */}
                      <div className="absolute top-4 right-4 z-10">
                        <label className="relative flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedShots.has(shot.id)}
                            onChange={() => toggleShotSelection(shot.id)}
                            className="sr-only peer"
                          />
                          {/* 自定义复选框 */}
                          <div className="w-5 h-5 rounded border border-white/20 bg-white/10 peer-checked:bg-purple-500 peer-checked:border-purple-500 transition-all duration-200 flex items-center justify-center">
                            {/* 勾号图标 */}
                            <svg
                              className={`w-3 h-3 text-white transition-all duration-200 ${selectedShots.has(shot.id) ? 'scale-100' : 'scale-0'}`}
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                            </svg>
                          </div>
                        </label>
                      </div>

                      <SortableShotCard
                        shot={shot}
                        displayIndex={index + 1}
                        characters={characters}
                        onUpdate={handleUpdateShot}
                        onGenerate={handleGenerateShot}
                        onRefresh={loadProjectDetail}
                        onInsertBefore={handleInsertBefore}
                        onInsertAfter={handleInsertAfter}
                      />
                    </div>
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>
      </div>

      {/* 批量导入弹窗 */}
      <BatchImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImport={handleBatchImport}
      />

      {/* 插入分镜弹窗 */}
      <BatchImportModal
        isOpen={showInsertModal}
        onClose={() => {
          setShowInsertModal(false)
          setInsertPosition(null)
        }}
        onImport={handleInsert}
        title={insertPosition?.before ? '在分镜前插入' : '在分镜后插入'}
      />

      {/* 导出项目弹窗 */}
      <ExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        videos={shots}
        projectName={project?.name || '项目'}
      />

      {/* 播放器弹窗 */}
      <ProjectPlayer
        isOpen={showPlayer}
        onClose={() => setShowPlayer(false)}
        videos={shots}
        projectName={project?.name || '项目'}
      />
    </>
  )
}

// SortableShotCard 包装组件
function SortableShotCard({
  shot,
  displayIndex,
  characters,
  onUpdate,
  onGenerate,
  onRefresh,
  onInsertBefore,
  onInsertAfter,
}: {
  shot: Shot
  displayIndex: number
  characters: Character[]
  onUpdate: (shotId: string, data: any) => Promise<void>
  onGenerate: (shotId: string) => Promise<void>
  onRefresh: () => void
  onInsertBefore?: (shotId: string) => void
  onInsertAfter?: (shotId: string) => void
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: shot.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div ref={setNodeRef} style={style}>
      <ShotCard
        shot={shot}
        displayIndex={displayIndex}
        characters={characters}
        onUpdate={onUpdate}
        onGenerate={onGenerate}
        onRefresh={onRefresh}
        onInsertBefore={onInsertBefore}
        onInsertAfter={onInsertAfter}
        isDragging={isDragging}
        dragHandleProps={{
          ...attributes,
          ...listeners,
        }}
      />
    </div>
  )
}
