'use client'

import { useState, useRef, useEffect } from 'react'
import { X, Play, Pause, RotateCcw, SkipBack, SkipForward } from 'lucide-react'

interface Video {
  id: string
  shot_index: number
  prompt: string
  result_video_url: string | null
}

interface ProjectPlayerProps {
  isOpen: boolean
  onClose: () => void
  videos: Video[]
  projectName: string
}

export default function ProjectPlayer({ isOpen, onClose, videos, projectName }: ProjectPlayerProps) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [hasStarted, setHasStarted] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)

  // 过滤出已完成且有视频的分镜
  const completedVideos = videos.filter(v => v.result_video_url) as Array<{
    id: string
    shot_index: number
    prompt: string
    result_video_url: string
  }>

  useEffect(() => {
    // 当弹窗打开时，默认开始播放第一个视频
    if (isOpen && !hasStarted && completedVideos.length > 0) {
      handlePlay()
      setHasStarted(true)
    }
  }, [isOpen])

  useEffect(() => {
    // 当索引变化时，播放新视频
    if (videoRef.current && hasStarted) {
      videoRef.current.play().catch(() => {
        setIsPlaying(false)
      })
      setIsPlaying(true)
    }
  }, [currentIndex])

  const handlePlay = () => {
    if (videoRef.current) {
      videoRef.current.play().then(() => {
        setIsPlaying(true)
      }).catch(() => {
        setIsPlaying(false)
      })
    }
  }

  const handlePause = () => {
    if (videoRef.current) {
      videoRef.current.pause()
      setIsPlaying(false)
    }
  }

  const handleTogglePlay = () => {
    if (isPlaying) {
      handlePause()
    } else {
      handlePlay()
    }
  }

  const handleEnded = () => {
    // 当前视频播放完毕，自动播放下一个
    if (currentIndex < completedVideos.length - 1) {
      setCurrentIndex(currentIndex + 1)
    } else {
      // 所有视频播放完毕
      setIsPlaying(false)
      setHasStarted(false)
    }
  }

  const handlePrevious = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1)
    }
  }

  const handleNext = () => {
    if (currentIndex < completedVideos.length - 1) {
      setCurrentIndex(currentIndex + 1)
    }
  }

  const handleRestart = () => {
    setCurrentIndex(0)
    setHasStarted(false)
    setIsPlaying(false)
    // 重置并重新开始
    setTimeout(() => {
      setHasStarted(true)
      handlePlay()
    }, 100)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'Escape':
        onClose()
        break
      case ' ':
        e.preventDefault()
        handleTogglePlay()
        break
      case 'ArrowLeft':
        handlePrevious()
        break
      case 'ArrowRight':
        handleNext()
        break
    }
  }

  if (!isOpen) return null

  if (completedVideos.length === 0) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-sm">
        <div className="bg-gray-900 border border-white/10 rounded-2xl p-8 max-w-md text-center">
          <h2 className="text-xl font-bold mb-4">暂无可播放视频</h2>
          <p className="text-gray-400 mb-6">项目中还没有已生成的视频</p>
          <button onClick={onClose} className="px-6 py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl">
            关闭
          </button>
        </div>
      </div>
    )
  }

  const currentVideo = completedVideos[currentIndex]

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black"
      onClick={onClose}
      onKeyDown={handleKeyDown}
      tabIndex={0}
    >
      {/* 视频播放区域 */}
      <div
        className="relative w-full h-full max-h-screen flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶部控制栏 */}
        <div className="flex items-center justify-between p-4 bg-gradient-to-b from-black/80 to-transparent">
          <div className="text-white">
            <h2 className="text-lg font-semibold">{projectName}</h2>
            <p className="text-sm text-gray-400">
              第 {currentIndex + 1} / {completedVideos.length} 个片段
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-white/10 rounded-full transition-colors"
            title="关闭 (ESC)"
          >
            <X className="w-6 h-6 text-white" />
          </button>
        </div>

        {/* 视频容器 */}
        <div className="flex-1 flex items-center justify-center bg-black">
          <video
            ref={videoRef}
            key={currentVideo.id}
            src={currentVideo.result_video_url}
            className="max-w-full max-h-full object-contain"
            onEnded={handleEnded}
            playsInline
          />
        </div>

        {/* 进度条 */}
        <div className="h-1 bg-white/20">
          {completedVideos.map((_, index) => (
            <div
              key={index}
              className={`h-full transition-all duration-300 ${
                index < currentIndex
                  ? 'bg-green-500'
                  : index === currentIndex
                  ? 'bg-purple-500'
                  : 'bg-white/30'
              }`}
              style={{ width: `${100 / completedVideos.length}%` }}
            />
          ))}
        </div>

        {/* 底部控制栏 */}
        <div className="flex items-center justify-between p-4 bg-gradient-to-t from-black/80 to-transparent">
          {/* 当前视频信息 */}
          <div className="flex-1 mr-8 text-white">
            <p className="text-sm font-medium line-clamp-1">{currentVideo.prompt}</p>
            <p className="text-xs text-gray-400 mt-1">
              原序号: #{currentVideo.shot_index}
            </p>
          </div>

          {/* 播放控制按钮 */}
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrevious}
              disabled={currentIndex === 0}
              className="p-3 hover:bg-white/10 rounded-full transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              title="上一个 (←)"
            >
              <SkipBack className="w-6 h-6 text-white" />
            </button>

            <button
              onClick={handleTogglePlay}
              className="p-4 bg-white/10 hover:bg-white/20 rounded-full transition-colors"
              title={isPlaying ? '暂停 (空格)' : '播放 (空格)'}
            >
              {isPlaying ? (
                <Pause className="w-8 h-8 text-white" />
              ) : (
                <Play className="w-8 h-8 text-white ml-1" />
              )}
            </button>

            <button
              onClick={handleNext}
              disabled={currentIndex === completedVideos.length - 1}
              className="p-3 hover:bg-white/10 rounded-full transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              title="下一个 (→)"
            >
              <SkipForward className="w-6 h-6 text-white" />
            </button>

            {currentIndex === completedVideos.length - 1 && !isPlaying && (
              <button
                onClick={handleRestart}
                className="p-3 hover:bg-white/10 rounded-full transition-colors ml-2"
                title="重新播放"
              >
                <RotateCcw className="w-6 h-6 text-white" />
              </button>
            )}
          </div>
        </div>

        {/* 键盘快捷键提示 */}
        <div className="absolute bottom-20 left-4 text-xs text-white/50">
          ESC: 关闭 | 空格: 暂停/播放 | ← →: 切换
        </div>
      </div>
    </div>
  )
}
