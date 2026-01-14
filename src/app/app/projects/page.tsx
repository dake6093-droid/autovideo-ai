'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import AppNav from '@/components/AppNav'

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

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [projectName, setProjectName] = useState('')
  const [projectDescription, setProjectDescription] = useState('')
  const [createBlankShot, setCreateBlankShot] = useState(false)
  const [creating, setCreating] = useState(false)

  // 加载项目列表
  useEffect(() => {
    loadProjects()
  }, [])

  const loadProjects = async () => {
    try {
      const res = await fetch('/api/projects')
      const data = await res.json()

      if (data.success) {
        setProjects(data.data)
      }
    } catch (error) {
      console.error('Failed to load projects:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleCreateProject = async () => {
    if (!projectName.trim()) return

    setCreating(true)
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: projectName.trim(),
          description: projectDescription.trim() || null,
          createBlankShot,
        }),
      })

      const data = await res.json()

      if (data.success) {
        // 关闭弹窗并重置表单
        setShowCreateModal(false)
        setProjectName('')
        setProjectDescription('')
        setCreateBlankShot(false)
        // 重新加载项目列表
        await loadProjects()
      } else {
        alert(data.message || '创建项目失败')
      }
    } catch (error) {
      console.error('Failed to create project:', error)
      alert('创建项目失败')
    } finally {
      setCreating(false)
    }
  }

  const handleDeleteProject = async (projectId: string, projectName: string) => {
    if (!confirm(`确定要删除项目 "${projectName}" 吗？此操作不可恢复。`)) {
      return
    }

    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: 'DELETE',
      })

      const data = await res.json()

      if (data.success) {
        // 从列表中移除已删除的项目
        setProjects(prev => prev.filter(p => p.id !== projectId))
      } else {
        alert(data.message || '删除项目失败')
      }
    } catch (error) {
      console.error('Failed to delete project:', error)
      alert('删除项目失败')
    }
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

  const getProgressPercentage = (project: Project) => {
    if (project.total_shots === 0) return 0
    return Math.round((project.completed_shots / project.total_shots) * 100)
  }

  return (
    <>
      <AppNav activePage="projects" />

      <div className="min-h-screen pt-20 pb-12 px-4 sm:px-6 lg:px-8">
        {/* 背景光效 */}
        <div className="ambient-glow"></div>
        <div className="ambient-glow-extra"></div>

        <div className="relative z-10 max-w-7xl mx-auto">
          {/* 页面标题 */}
          <div className="mb-8">
            <h1 className="text-3xl font-bold mb-2">项目管理</h1>
            <p className="text-gray-400">创建和管理你的视频项目，批量生成分镜内容</p>
          </div>

          {/* 操作栏 */}
          <div className="flex justify-between items-center mb-6">
            <div className="text-gray-400">
              共 {projects.length} 个项目
            </div>
            <button
              onClick={() => setShowCreateModal(true)}
              className="btn-primary"
            >
              <span className="text-lg mr-2">+</span>
              新建项目
            </button>
          </div>

          {/* 加载状态 */}
          {loading ? (
            <div className="text-center py-12">
              <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500"></div>
              <p className="mt-4 text-gray-400">加载中...</p>
            </div>
          ) : projects.length === 0 ? (
            /* 空状态 */
            <div className="text-center py-16">
              <div className="text-6xl mb-4">📁</div>
              <h3 className="text-xl font-semibold mb-2">还没有项目</h3>
              <p className="text-gray-400 mb-6">创建你的第一个项目，开始批量创作视频</p>
              <button
                onClick={() => setShowCreateModal(true)}
                className="btn-primary"
              >
                创建第一个项目
              </button>
            </div>
          ) : (
            /* 项目列表 */
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {projects.map(project => (
                <Link
                  key={project.id}
                  href={`/app/projects/${project.id}`}
                  className="group relative bg-white/5 backdrop-blur-md border border-white/10 rounded-2xl overflow-hidden hover:bg-white/10 transition-all duration-300 hover:border-purple-500/50 hover:shadow-xl hover:shadow-purple-500/20"
                >
                  {/* 顶部高亮边 */}
                  <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-purple-500 via-pink-500 to-purple-500 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>

                  {/* 渐变背景层 */}
                  <div className="absolute inset-0 bg-gradient-to-br from-purple-900/20 via-transparent to-pink-900/20 opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>

                  <div className="relative p-6">
                    {/* 项目标题 */}
                    <h3 className="text-xl font-semibold mb-2 group-hover:text-purple-400 transition-colors">
                      {project.name}
                    </h3>

                    {/* 项目描述 */}
                    {project.description && (
                      <p className="text-gray-400 text-sm mb-4 line-clamp-2">
                        {project.description}
                      </p>
                    )}

                    {/* 分镜统计 */}
                    <div className="mb-4">
                      <div className="flex justify-between text-sm mb-2">
                        <span className="text-gray-400">
                          {project.completed_shots}/{project.total_shots} 个分镜
                        </span>
                        <span className="text-purple-400">
                          {getProgressPercentage(project)}%
                        </span>
                      </div>
                      {/* 更细的进度条，紫粉渐变 */}
                      <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-purple-500 to-pink-500 transition-all duration-500"
                          style={{ width: `${getProgressPercentage(project)}%` }}
                        />
                      </div>
                    </div>

                  {/* 失败计数 */}
                  {project.failed_shots > 0 && (
                    <div className="mb-4 text-sm text-red-400">
                      ⚠️ {project.failed_shots} 个分镜生成失败
                    </div>
                  )}

                  {/* 元信息 */}
                  <div className="flex justify-between items-center text-xs text-gray-500">
                    <span>创建于 {formatDate(project.created_at)}</span>
                    {project.total_cost_credits > 0 && (
                      <span className="text-yellow-400">
                        {project.total_cost_credits} 积分
                      </span>
                    )}
                  </div>

                  {/* 删除按钮（阻止冒泡） */}
                  <button
                    onClick={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      handleDeleteProject(project.id, project.name)
                    }}
                    className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity p-2 hover:bg-white/10 rounded-lg"
                    title="删除项目"
                  >
                    <svg className="w-5 h-5 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 创建项目弹窗 */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* 背景遮罩 */}
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setShowCreateModal(false)}
          />

          {/* 弹窗内容 */}
          <div className="relative bg-gray-900/95 backdrop-blur-xl border border-white/10 rounded-2xl p-6 w-full max-w-md">
            <h2 className="text-2xl font-bold mb-6">创建新项目</h2>

            <div className="space-y-4">
              {/* 项目名称 */}
              <div>
                <label className="block text-sm font-medium mb-2">项目名称 *</label>
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="例如：第一集、我的动画系列..."
                  className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-500/20 transition-all"
                  autoFocus
                  maxLength={100}
                />
              </div>

              {/* 项目描述 */}
              <div>
                <label className="block text-sm font-medium mb-2">项目描述（可选）</label>
                <textarea
                  value={projectDescription}
                  onChange={(e) => setProjectDescription(e.target.value)}
                  placeholder="描述这个项目的主题、风格等..."
                  rows={3}
                  className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-500/20 transition-all resize-none"
                  maxLength={500}
                />
              </div>

              {/* 创建空白分镜选项 */}
              <div className="flex items-start gap-3 p-3 bg-violet-500/5 border border-violet-500/20 rounded-lg">
                <input
                  type="checkbox"
                  id="createBlankShot"
                  checked={createBlankShot}
                  onChange={(e) => setCreateBlankShot(e.target.checked)}
                  className="mt-1 w-4 h-4 rounded border-white/20 bg-white/5 text-violet-500 focus:ring-violet-500 focus:ring-offset-0"
                />
                <div className="flex-1">
                  <label htmlFor="createBlankShot" className="block text-sm font-medium text-violet-300 cursor-pointer">
                    创建空白分镜
                  </label>
                  <p className="text-xs text-gray-400 mt-1">
                    选中后，项目将包含 1 个空白分镜，你可以进入项目后直接编辑
                  </p>
                </div>
              </div>
            </div>

            {/* 按钮 */}
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setShowCreateModal(false)}
                disabled={creating}
                className="flex-1 px-6 py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl font-medium transition-all disabled:opacity-50"
              >
                取消
              </button>
              <button
                onClick={handleCreateProject}
                disabled={creating || !projectName.trim()}
                className="flex-1 btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {creating ? '创建中...' : '创建项目'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
