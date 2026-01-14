'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

interface StatusItem {
  name: string
  configured: boolean
  valid?: boolean
  error?: string
  fixInstruction?: string
}

interface StatusResponse {
  results: StatusItem[]
}

export default function StatusPage() {
  const [status, setStatus] = useState<StatusItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function fetchStatus() {
      try {
        const res = await fetch('/api/status')
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${res.statusText}`)
        }
        const data: StatusResponse = await res.json()
        setStatus(data.results)
      } catch (err: any) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }

    fetchStatus()
  }, [])

  function getStatusIcon(item: StatusItem) {
    if (!item.configured) {
      return <span className="text-red-500">✗</span>
    }
    if (item.valid === false) {
      return <span className="text-yellow-500">⚠</span>
    }
    if (item.valid === true) {
      return <span className="text-green-500">✓</span>
    }
    return <span className="text-gray-400">?</span>
  }

  function getStatusText(item: StatusItem) {
    if (!item.configured) return '未配置'
    if (item.valid === false) return '配置错误'
    if (item.valid === true) return '已配置'
    return '未知'
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">检查系统状态中...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="max-w-md w-full mx-4 bg-white rounded-lg shadow-md p-8">
          <h1 className="text-2xl font-bold text-red-600 mb-4">状态检查失败</h1>
          <p className="text-gray-600 mb-4">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="w-full px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
          >
            重新加载
          </button>
        </div>
      </div>
    )
  }

  const allValid = status.every(item => item.configured && item.valid !== false)

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-3xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">系统状态</h1>
          <p className="text-gray-600">
            {allValid ? '✅ 所有配置正常' : '⚠️ 存在配置问题，请检查下方详情'}
          </p>
        </div>

        {/* Status Cards */}
        <div className="space-y-4 mb-8">
          {status.map((item, index) => (
            <div
              key={index}
              className={`bg-white rounded-lg shadow-md p-6 border-l-4 ${
                !item.configured
                  ? 'border-red-500'
                  : item.valid === false
                    ? 'border-yellow-500'
                    : item.valid === true
                      ? 'border-green-500'
                      : 'border-gray-300'
              }`}
            >
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{getStatusIcon(item)}</span>
                  <h3 className="text-lg font-semibold text-gray-900">{item.name}</h3>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-sm font-medium ${
                    !item.configured
                      ? 'bg-red-100 text-red-700'
                      : item.valid === false
                        ? 'bg-yellow-100 text-yellow-700'
                        : item.valid === true
                          ? 'bg-green-100 text-green-700'
                          : 'bg-gray-100 text-gray-700'
                  }`}
                >
                  {getStatusText(item)}
                </span>
              </div>

              {item.error && (
                <div className="mb-3 p-3 bg-red-50 rounded-md">
                  <p className="text-sm text-red-700">{item.error}</p>
                </div>
              )}

              {item.fixInstruction && (
                <div className="p-3 bg-blue-50 rounded-md">
                  <p className="text-sm font-medium text-blue-900 mb-1">修复方法：</p>
                  <p className="text-sm text-blue-700 whitespace-pre-wrap">{item.fixInstruction}</p>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Actions */}
        <div className="flex gap-4">
          <button
            onClick={() => window.location.reload()}
            className="px-6 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
          >
            重新检查
          </button>
          <Link
            href="/"
            className="px-6 py-2 border border-gray-300 text-gray-700 rounded-md hover:bg-gray-50 transition-colors"
          >
            返回首页
          </Link>
        </div>
      </div>
    </div>
  )
}
