'use client'

import { useState } from 'react'

interface BatchImportModalProps {
  isOpen: boolean
  onClose: () => void
  onImport: (prompts: string[], defaultDuration: number, defaultAspectRatio: string) => Promise<void>
  title?: string
}

export default function BatchImportModal({ isOpen, onClose, onImport, title }: BatchImportModalProps) {
  const [promptsText, setPromptsText] = useState('')
  const [defaultDuration, setDefaultDuration] = useState(10) // 默认 10 秒
  const [defaultAspectRatio, setDefaultAspectRatio] = useState('16:9')
  const [importing, setImporting] = useState(false)

  if (!isOpen) return null

  const handleImport = async () => {
    // 解析提示词（每行一个）
    const prompts = promptsText
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0)

    if (prompts.length === 0) {
      alert('请输入至少一个提示词')
      return
    }

    if (prompts.length > 100) {
      alert('单次最多创建 100 个分镜')
      return
    }

    setImporting(true)
    try {
      await onImport(prompts, defaultDuration, defaultAspectRatio)

      // 成功后重置并关闭
      setPromptsText('')
      setDefaultDuration(10) // 重置为 10 秒
      setDefaultAspectRatio('16:9')
      onClose()
    } catch (error) {
      console.error('Failed to import shots:', error)
      alert('导入失败')
    } finally {
      setImporting(false)
    }
  }

  const getExampleText = () => {
    return `一只可爱的小猫在花园里玩耍
阳光明媚的海滩，海浪轻轻拍打沙滩
夜空中繁星点点，月亮高挂
城市街道的车水马龙
森林里的小溪潺潺流淌`
  }

  const fillExample = () => {
    setPromptsText(getExampleText())
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* 背景遮罩 */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* 弹窗内容 */}
      <div className="relative bg-gray-900/95 backdrop-blur-xl border border-white/10 rounded-2xl p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* 顶部高亮边 */}
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-purple-500 via-pink-500 to-purple-500 rounded-t-2xl"></div>

        <h2 className="text-2xl font-bold mb-6">{title || '批量导入分镜'}</h2>

        <div className="space-y-4">
          {/* 提示词输入区 */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="block text-sm font-medium">
                提示词列表 <span className="text-red-400">*</span>
              </label>
              <button
                type="button"
                onClick={fillExample}
                className="text-xs text-purple-400 hover:text-purple-300 transition-colors"
              >
                填充示例
              </button>
            </div>
            <textarea
              value={promptsText}
              onChange={(e) => setPromptsText(e.target.value)}
              placeholder="每行输入一个镜头的提示词，例如：&#10;一只可爱的小猫在花园里玩耍&#10;阳光明媚的海滩，海浪轻轻拍打沙滩"
              rows={10}
              className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:shadow-purple-500/30 transition-all resize-none font-mono text-sm"
            />
            <p className="text-xs text-gray-500 mt-1">
              当前行数: {promptsText.split('\n').filter(line => line.trim()).length} / 100
            </p>
          </div>

          {/* 默认参数设置 */}
          <div className="grid grid-cols-2 gap-4">
            {/* 默认时长 */}
            <div>
              <label className="block text-sm font-medium mb-2">默认时长</label>
              <select
                value={defaultDuration}
                onChange={(e) => setDefaultDuration(Number(e.target.value))}
                className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:border-purple-500 focus:outline-none transition-all"
              >
                <option value={10}>10 秒</option>
                <option value={15}>15 秒</option>
              </select>
            </div>

            {/* 默认比例 */}
            <div>
              <label className="block text-sm font-medium mb-2">默认比例</label>
              <select
                value={defaultAspectRatio}
                onChange={(e) => setDefaultAspectRatio(e.target.value)}
                className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:border-purple-500 focus:outline-none transition-all"
              >
                <option value="16:9">横屏 (16:9)</option>
                <option value="9:16">竖屏 (9:16)</option>
              </select>
            </div>
          </div>

          {/* 说明文字 */}
          <div className="p-4 bg-blue-500/10 border border-blue-500/30 rounded-xl">
            <p className="text-sm text-blue-300">
              💡 提示：导入后的分镜处于草稿状态，不计入积分。你可以在分镜列表中逐个精修后再批量生成。
            </p>
          </div>
        </div>

        {/* 按钮 */}
        <div className="flex gap-3 mt-6">
          <button
            onClick={onClose}
            disabled={importing}
            className="flex-1 px-6 py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl font-medium transition-all disabled:opacity-50"
          >
            取消
          </button>
          <button
            onClick={handleImport}
            disabled={importing || promptsText.trim().length === 0}
            className="flex-1 btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {importing ? '导入中...' : '创建分镜'}
          </button>
        </div>
      </div>
    </div>
  )
}
