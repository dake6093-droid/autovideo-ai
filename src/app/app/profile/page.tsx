'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client-browser'
import AppNav from '@/components/AppNav'

interface CreditInfo {
  balance: number
  reserved: number
  available: number
  total_earned: number
  total_consumed: number
}

interface Transaction {
  id: string
  type: 'reserve' | 'capture' | 'release' | 'topup'
  amount: number
  balance_after: number
  reference_type: string
  reference_id: string
  details: any
  created_at: string
}

export default function ProfilePage() {
  const [user, setUser] = useState<any>(null)
  const [credits, setCredits] = useState<CreditInfo | null>(null)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'balance' | 'pricing' | 'history'>('balance')

  useEffect(() => {
    fetchData()
  }, [activeTab])

  const fetchData = async () => {
    try {
      setLoading(true)
      const supabase = createClient()

      // 获取用户信息
      const { data: { user: userData } } = await supabase.auth.getUser()
      setUser(userData)

      if (!userData) {
        setLoading(false)
        return
      }

      // 根据当前tab获取数据
      if (activeTab === 'balance' || !credits) {
        const creditsRes = await fetch('/api/credits')
        const creditsData = await creditsRes.json()
        if (creditsData.success) {
          setCredits(creditsData.data)
        }
      }

      if (activeTab === 'history' || transactions.length === 0) {
        const transRes = await fetch('/api/credits/transactions?limit=50')
        const transData = await transRes.json()
        if (transData.success) {
          setTransactions(transData.data.transactions)
        }
      }
    } catch (err) {
      console.error('Failed to fetch data:', err)
    } finally {
      setLoading(false)
    }
  }

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    window.location.href = '/'
  }

  const getTransactionTypeText = (type: string) => {
    const typeMap: Record<string, string> = {
      reserve: '预留',
      capture: '扣费',
      release: '释放',
      topup: '充值',
    }
    return typeMap[type] || type
  }

  const getTransactionTypeColor = (type: string) => {
    const colorMap: Record<string, string> = {
      reserve: 'text-warning',
      capture: 'text-error',
      release: 'text-success',
      topup: 'text-primary',
    }
    return colorMap[type] || 'text-text-secondary'
  }

  const getTransactionAmountColor = (type: string) => {
    if (type === 'topup' || type === 'release') return 'text-success'
    if (type === 'capture') return 'text-error'
    return 'text-warning'
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#030305] flex items-center justify-center">
        <div className="ambient-glow" />
        <div className="ambient-glow-extra" />
        <div className="relative z-10 text-center">
          <p className="text-slate-400 mb-4">请先登录</p>
          <Link
            href="/login"
            className="px-6 py-2 bg-violet-600 text-white rounded-md hover:bg-violet-700 transition-colors"
          >
            去登录
          </Link>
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
      <AppNav />

      {/* 主内容 */}
      <main className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Tab切换 */}
        <div className="glass-card overflow-hidden">
          <div className="flex border-b border-white/5">
            <button
              onClick={() => setActiveTab('balance')}
              className={`flex-1 px-6 py-4 text-center font-medium transition-colors ${
                activeTab === 'balance'
                  ? 'text-violet-400 border-b-2 border-violet-500'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              积分余额
            </button>
            <button
              onClick={() => setActiveTab('pricing')}
              className={`flex-1 px-6 py-4 text-center font-medium transition-colors ${
                activeTab === 'pricing'
                  ? 'text-violet-400 border-b-2 border-violet-500'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              价格说明
            </button>
            <button
              onClick={() => setActiveTab('history')}
              className={`flex-1 px-6 py-4 text-center font-medium transition-colors ${
                activeTab === 'history'
                  ? 'text-violet-400 border-b-2 border-violet-500'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              交易记录
            </button>
          </div>

          {/* 积分余额内容 */}
          {activeTab === 'balance' && (
            <div className="p-6">
              {loading ? (
                <div className="text-center py-12 text-slate-400">加载中...</div>
              ) : credits ? (
                <div className="space-y-6">
                  {/* 可用余额 */}
                  <div className="bg-gradient-to-br from-violet-600 to-cyan-500 rounded-lg p-6 text-white">
                    <p className="text-sm opacity-80 mb-2">可用积分</p>
                    <p className="text-4xl font-bold">{credits.available}</p>
                  </div>

                  {/* 充值提示 */}
                  <div className="bg-white/5 border border-violet-500/20 rounded-lg p-4 backdrop-blur-sm">
                    <p className="text-sm text-gray-300">
                      💡 需要充值积分？请联系管理员进行充值。
                    </p>
                  </div>
                </div>
              ) : (
                <div className="text-center py-12 text-red-400">加载积分信息失败</div>
              )}
            </div>
          )}

          {/* 价格说明内容 */}
          {activeTab === 'pricing' && (
            <div className="p-6">
              <div className="space-y-4">
                {/* 角色创建 */}
                <div className="bg-white/5 border border-white/10 rounded-lg p-5 backdrop-blur-sm hover:bg-white/10 transition-all">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <h3 className="text-lg font-semibold text-white mb-2">角色创建</h3>
                      <p className="text-sm text-slate-400">创建 AI 数字角色，用于视频生成</p>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-bold text-violet-400">60</p>
                      <p className="text-xs text-slate-500">积分/次</p>
                    </div>
                  </div>
                  <div className="mt-3 pt-3 border-t border-white/5 text-xs text-slate-500">
                    <span>✓ 支持视频上传</span>
                    <span className="mx-2">•</span>
                    <span>✓ 支持实时录制</span>
                    <span className="mx-2">•</span>
                    <span>✓ 失败自动退款</span>
                  </div>
                </div>

                {/* 视频生成 */}
                <div className="bg-white/5 border border-white/10 rounded-lg p-5 backdrop-blur-sm hover:bg-white/10 transition-all">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="text-lg font-semibold text-white mb-1">视频生成</h3>
                      <p className="text-sm text-slate-400">AI 智能生成视频内容</p>
                    </div>
                  </div>

                  {/* 价格选项 */}
                  <div className="grid grid-cols-2 gap-3">
                    {/* 10秒视频 */}
                    <div className="bg-black/20 border border-white/10 rounded-lg p-4 hover:border-violet-500/30 transition-all">
                      <div className="flex items-baseline gap-1 mb-2">
                        <span className="text-3xl font-bold text-violet-400">150</span>
                        <span className="text-sm text-slate-400">积分</span>
                      </div>
                      <div className="text-sm font-medium text-white mb-1">10 秒视频</div>
                      <div className="text-xs text-slate-500">每秒 15 积分</div>
                    </div>

                    {/* 15秒视频 */}
                    <div className="bg-black/20 border border-white/10 rounded-lg p-4 hover:border-violet-500/30 transition-all">
                      <div className="flex items-baseline gap-1 mb-2">
                        <span className="text-3xl font-bold text-violet-400">200</span>
                        <span className="text-sm text-slate-400">积分</span>
                      </div>
                      <div className="text-sm font-medium text-white mb-1">15 秒视频</div>
                      <div className="text-xs text-slate-500">每秒 13.3 积分</div>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-white/5 text-xs text-slate-500">
                    <span>✓ 高清质量</span>
                    <span className="mx-2">•</span>
                    <span>✓ 多种尺寸</span>
                    <span className="mx-2">•</span>
                    <span>✓ 失败自动退款</span>
                  </div>
                </div>

                {/* 温馨提示 */}
                <div className="bg-violet-500/10 border border-violet-500/20 rounded-lg p-4">
                  <div className="flex items-start gap-3">
                    <svg className="w-5 h-5 text-violet-400 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <div className="text-sm text-slate-300 space-y-1">
                      <p className="font-medium text-violet-300">温馨提示</p>
                      <p>• 所有任务失败时，积分会自动退回您的账户</p>
                      <p>• 积分在任务开始时会先被预留，完成后才实际扣除</p>
                      <p>• 价格可能会根据服务成本进行调整，请关注最新公告</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 交易记录内容 */}
          {activeTab === 'history' && (
            <div className="p-6">
              {loading ? (
                <div className="text-center py-12 text-slate-400">加载中...</div>
              ) : transactions.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-white/10">
                        <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">类型</th>
                        <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">金额</th>
                        <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">余额后</th>
                        <th className="text-left py-3 px-4 text-sm font-medium text-slate-400">时间</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transactions.map((tx) => (
                        <tr key={tx.id} className="border-b border-white/5 hover:bg-white/5">
                          <td className="py-3 px-4">
                            <span className={`text-sm font-medium ${
                              tx.type === 'reserve' ? 'text-yellow-400' :
                              tx.type === 'capture' ? 'text-red-400' :
                              tx.type === 'release' ? 'text-green-400' :
                              tx.type === 'topup' ? 'text-violet-400' :
                              'text-slate-400'
                            }`}>
                              {getTransactionTypeText(tx.type)}
                            </span>
                          </td>
                          <td className={`py-3 px-4 text-sm font-medium ${
                            tx.type === 'topup' || tx.type === 'release' ? 'text-green-400' :
                            tx.type === 'capture' ? 'text-red-400' :
                            'text-yellow-400'
                          }`}>
                            {tx.type === 'topup' || tx.type === 'release' ? '+' : '-'}
                            {tx.amount}
                          </td>
                          <td className="py-3 px-4 text-sm text-slate-300">{tx.balance_after}</td>
                          <td className="py-3 px-4 text-sm text-slate-500">
                            {new Date(tx.created_at).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center py-12 text-slate-500">
                  暂无交易记录
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* 底部版权信息 */}
      <footer className="py-8 bg-black/30 border-t border-white/5 backdrop-blur-sm">
        <div className="max-w-4xl mx-auto px-6 lg:px-8 text-center">
          <p className="text-slate-500 text-sm">
            © 2026 AutoVideo AI. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  )
}
