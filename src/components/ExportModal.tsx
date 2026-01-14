'use client'

import { useState } from 'react'
import { Download, Copy, Check, Video } from 'lucide-react'

interface Video {
  id: string
  shot_index: number
  prompt: string
  result_video_url: string | null
}

interface ExportModalProps {
  isOpen: boolean
  onClose: () => void
  videos: Video[]
  projectName: string
}

export default function ExportModal({ isOpen, onClose, videos, projectName }: ExportModalProps) {
  const [copied, setCopied] = useState(false)
  const [copiedAll, setCopiedAll] = useState(false)

  if (!isOpen) return null

  const completedVideos = videos.filter(v => v.result_video_url) as Array<{
    id: string
    shot_index: number
    prompt: string
    result_video_url: string
  }>

  const handleCopyLink = (url: string) => {
    navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleCopyAllLinks = () => {
    const allLinks = completedVideos
      .map((v, index) => `${index + 1}. #${v.shot_index} ${v.prompt}\n${v.result_video_url}`)
      .join('\n\n')

    navigator.clipboard.writeText(allLinks)
    setCopiedAll(true)
    setTimeout(() => setCopiedAll(false), 2000)
  }

  const handleCopyUrlsOnly = () => {
    const urlsOnly = completedVideos.map(v => v.result_video_url).join('\n')
    navigator.clipboard.writeText(urlsOnly)
    setCopiedAll(true)
    setTimeout(() => setCopiedAll(false), 2000)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* 背景遮罩 */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* 弹窗内容 */}
      <div className="relative bg-gray-900/95 backdrop-blur-xl border border-white/10 rounded-2xl p-6 w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* 顶部高亮边 */}
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-purple-500 via-pink-500 to-purple-500 rounded-t-2xl"></div>

        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold">导出项目视频</h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="mb-4 p-4 bg-purple-500/10 border border-purple-500/30 rounded-xl">
          <p className="text-sm text-purple-300">
            <span className="font-semibold">{projectName}</span> - 共 {completedVideos.length} 个已生成视频
          </p>
        </div>

        {completedVideos.length === 0 ? (
          <div className="text-center py-12">
            <Video className="w-16 h-16 mx-auto mb-4 text-gray-600" />
            <p className="text-gray-400">暂无已生成的视频</p>
          </div>
        ) : (
          <>
            {/* 操作按钮 */}
            <div className="flex gap-3 mb-6">
              <button
                onClick={handleCopyUrlsOnly}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-purple-600 hover:bg-purple-700 rounded-xl font-medium transition-all"
              >
                <Copy className="w-4 h-4" />
                {copiedAll ? '已复制！' : '复制所有链接'}
              </button>
              <button
                onClick={handleCopyAllLinks}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl font-medium transition-all"
              >
                <Copy className="w-4 h-4" />
                复制详细信息
              </button>
            </div>

            {/* 视频列表 */}
            <div className="space-y-3">
              {completedVideos.map((video, index) => (
                <div
                  key={video.id}
                  className="bg-white/5 border border-white/10 rounded-xl p-4 hover:bg-white/10 transition-all"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-xs font-mono text-purple-400">#{index + 1}</span>
                        <span className="text-xs font-mono text-gray-500">原序号: #{video.shot_index}</span>
                      </div>
                      <p className="text-sm text-gray-300 line-clamp-2 mb-2">
                        {video.prompt}
                      </p>
                      <a
                        href={video.result_video_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-purple-400 hover:text-purple-300 break-all"
                      >
                        {video.result_video_url}
                      </a>
                    </div>
                    <button
                      onClick={() => handleCopyLink(video.result_video_url)}
                      className="flex-shrink-0 p-2 hover:bg-white/10 rounded-lg transition-colors"
                      title="复制链接"
                    >
                      {copied ? (
                        <Check className="w-5 h-5 text-green-400" />
                      ) : (
                        <Copy className="w-5 h-5 text-gray-400" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* 使用说明 */}
            <div className="mt-6 p-4 bg-blue-500/10 border border-blue-500/30 rounded-xl">
              <p className="text-sm text-blue-300">
                💡 <strong>使用提示：</strong>
                <ul className="mt-2 ml-4 list-disc space-y-1">
                  <li>点击"复制所有链接"可快速复制纯链接，适合迅雷等下载工具</li>
                  <li>点击"复制详细信息"会包含序号和提示词，方便整理</li>
                  <li>每个视频右侧也有单独复制按钮</li>
                </ul>
              </p>
            </div>
          </>
        )}

        {/* 关闭按钮 */}
        <div className="mt-6">
          <button
            onClick={onClose}
            className="w-full px-6 py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl font-medium transition-all"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  )
}
