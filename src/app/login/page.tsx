'use client'

import { useState, Suspense, useRef, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client-browser'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirectTo = searchParams.get('redirect') || '/app/videos'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<'login' | 'signup'>('login')

  // Parallax effect
  const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 })
  const leftPanelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!leftPanelRef.current) return
      const rect = leftPanelRef.current.getBoundingClientRect()
      const x = (e.clientX - rect.left - rect.width / 2) / 20 // 轻微移动
      const y = (e.clientY - rect.top - rect.height / 2) / 20
      setMousePosition({ x, y })
    }

    window.addEventListener('mousemove', handleMouseMove)
    return () => window.removeEventListener('mousemove', handleMouseMove)
  }, [])

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const supabase = createClient()

      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        })

        if (error) {
          if (error.message.includes('Email not confirmed')) {
            setError('请先验证邮箱。检查收件箱点击验证链接后，再重新登录。')
          } else {
            setError(error.message)
          }
          return
        }

        router.push(redirectTo)
        router.refresh()
      } else {
        const { error } = await supabase.auth.signUp({
          email,
          password,
        })

        if (error) {
          setError(error.message)
          return
        }

        setError('SUCCESS: 注册成功！请检查邮箱（包括垃圾邮件文件夹）点击验证链接。验证后即可登录。')
      }
    } catch (err) {
      setError(mode === 'login' ? '登录失败，请稍后重试' : '注册失败，请稍后重试')
    } finally {
      setLoading(false)
    }
  }

  const toggleMode = () => {
    setMode(mode === 'login' ? 'signup' : 'login')
    setError(null)
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* 左侧 - 品牌展示区（桌面端显示，移动端隐藏） */}
      <div
        ref={leftPanelRef}
        className="hidden lg:flex lg:w-1/2 relative overflow-hidden"
      >
        {/* Aurora 背景 - 流动的渐变 */}
        <div
          className="absolute inset-0 opacity-80"
          style={{
            background: 'linear-gradient(135deg, #4c1d95 0%, #581c87 25%, #6b21a8 50%, #4338ca 75%, #312e81 100%)',
            backgroundSize: '400% 400%',
            animation: 'aurora 15s ease infinite',
          }}
        />

        {/* 装饰性光晕效果 - Parallax */}
        <div
          className="absolute top-1/4 left-1/4 w-96 h-96 bg-purple-500/30 rounded-full blur-3xl animate-pulse"
          style={{
            transform: `translate(${mousePosition.x}px, ${mousePosition.y}px)`,
            transition: 'transform 0.3s ease-out',
          }}
        />
        <div
          className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-indigo-500/20 rounded-full blur-3xl"
          style={{
            transform: `translate(${-mousePosition.x * 0.5}px, ${-mousePosition.y * 0.5}px)`,
            transition: 'transform 0.3s ease-out',
          }}
        />

        {/* 额外的流动光斑 */}
        <div
          className="absolute top-1/3 right-1/3 w-64 h-64 bg-pink-500/20 rounded-full blur-3xl"
          style={{
            animation: 'float 8s ease-in-out infinite',
          }}
        />
        <div
          className="absolute bottom-1/3 left-1/3 w-48 h-48 bg-violet-400/15 rounded-full blur-2xl"
          style={{
            animation: 'float 10s ease-in-out infinite 2s',
          }}
        />

        {/* 装饰网格 */}
        <div className="absolute inset-0 opacity-10">
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: `
                linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px),
                linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)
              `,
              backgroundSize: '50px 50px',
            }}
          />
        </div>

        {/* 左下角 Logo 和 Slogan */}
        <div className="absolute bottom-12 left-12 z-10">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-12 h-12 bg-gradient-to-br from-violet-500 to-purple-600 rounded-xl shadow-lg shadow-purple-500/30" />
            <span className="text-3xl font-bold text-white">AutoVideo AI</span>
          </div>
          <p className="text-xl text-white/80 font-light">
            释放你的创意，一键生成 AI 漫剧
          </p>
        </div>

        {/* 浮动卡片装饰 - 添加悬浮动画 */}
        <div
          className="absolute top-1/4 right-16 bg-white/10 backdrop-blur-md rounded-2xl p-6 border border-white/20 shadow-2xl"
          style={{
            animation: 'float 6s ease-in-out infinite',
          }}
        >
          <div className="w-16 h-16 bg-gradient-to-br from-pink-500 to-violet-500 rounded-lg mb-3" />
          <div className="h-3 bg-white/30 rounded w-24 mb-2" />
          <div className="h-2 bg-white/20 rounded w-16" />
        </div>

        <div
          className="absolute bottom-1/3 left-16 bg-white/10 backdrop-blur-md rounded-2xl p-5 border border-white/20 shadow-2xl"
          style={{
            animation: 'float 6s ease-in-out infinite 3s', // 延迟 3s，错开动画
          }}
        >
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 bg-gradient-to-br from-emerald-500 to-teal-500 rounded-lg" />
            <div>
              <div className="h-2 bg-white/30 rounded w-20 mb-1" />
              <div className="h-2 bg-white/20 rounded w-14" />
            </div>
          </div>
        </div>

        {/* 自定义动画样式 */}
        <style jsx>{`
          @keyframes aurora {
            0% {
              background-position: 0% 50%;
            }
            50% {
              background-position: 100% 50%;
            }
            100% {
              background-position: 0% 50%;
            }
          }

          @keyframes float {
            0%, 100% {
              transform: translateY(0px);
            }
            50% {
              transform: translateY(-20px);
            }
          }
        `}</style>
      </div>

      {/* 右侧 - 登录表单区 */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-8" style={{ backgroundColor: '#0A0A0A' }}>
        <div className="w-full max-w-md">
          {/* 移动端 Logo（仅移动端显示） */}
          <Link href="/" className="flex items-center justify-center gap-2 mb-8 lg:hidden">
            <div className="w-10 h-10 bg-gradient-to-br from-violet-500 to-purple-600 rounded-lg" />
            <span className="text-2xl font-bold text-white">AutoVideo AI</span>
          </Link>

          {/* 标题 */}
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-white mb-2">欢迎回来</h1>
            <p className="text-gray-400">
              {mode === 'login' ? '登录你的账户以继续创作' : '创建账户开始你的 AI 漫剧之旅'}
            </p>
          </div>

          {/* 登录/注册表单 */}
          <div className="bg-white/5 backdrop-blur-sm rounded-2xl p-8 border border-white/10 shadow-xl">
            {/* 切换按钮 */}
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-semibold text-white">
                {mode === 'login' ? '账户登录' : '创建账户'}
              </h2>
              <button
                type="button"
                onClick={toggleMode}
                className="text-sm text-violet-400 hover:text-violet-300 transition-colors"
              >
                {mode === 'login' ? '没有账号？去注册' : '已有账号？去登录'}
              </button>
            </div>

            {/* 注册须知 */}
            {mode === 'signup' && (
              <div className="mb-6 p-4 bg-violet-500/10 border border-violet-500/20 rounded-xl">
                <p className="font-medium text-violet-300 mb-2 text-sm">注册须知</p>
                <ul className="space-y-1 text-xs text-violet-200/80">
                  <li>• 注册后需要验证邮箱才能登录</li>
                  <li>• 请检查邮箱（包括垃圾邮件文件夹）</li>
                  <li>• 点击验证链接后即可登录</li>
                </ul>
              </div>
            )}

            <form onSubmit={handleEmailAuth} className="space-y-5">
              {/* 邮箱输入 */}
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  邮箱地址
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your@email.com"
                  required
                  className="w-full h-12 px-4 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-500
                    focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent focus:bg-white/10
                    transition-all duration-200"
                />
              </div>

              {/* 密码输入 */}
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  密码
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="至少6位字符"
                    required
                    minLength={6}
                    className="w-full h-12 px-4 pr-12 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-500
                      focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent focus:bg-white/10
                      transition-all duration-200"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-violet-400 transition-colors focus:outline-none"
                    aria-label={showPassword ? '隐藏密码' : '显示密码'}
                  >
                    {showPassword ? (
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                      </svg>
                    ) : (
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>

              {/* 错误/成功消息 */}
              {error && (
                <div className={`p-4 rounded-xl text-sm ${
                  error.startsWith('SUCCESS')
                    ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-300'
                    : 'bg-red-500/10 border border-red-500/20 text-red-300'
                }`}>
                  {error.replace('SUCCESS: ', '')}
                </div>
              )}

              {/* 登录/注册按钮 */}
              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 bg-gradient-to-r from-violet-600 to-purple-600 text-white font-medium rounded-xl
                  hover:from-violet-500 hover:to-purple-500 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:ring-offset-2 focus:ring-offset-[#0A0A0A]
                  disabled:opacity-50 disabled:cursor-not-allowed
                  shadow-lg shadow-violet-900/30 hover:shadow-violet-900/50
                  transition-all duration-200"
              >
                {loading ? '处理中...' : mode === 'login' ? '登录' : '创建账户'}
              </button>
            </form>
          </div>

          {/* 返回首页 */}
          <div className="text-center mt-6">
            <Link href="/" className="text-gray-500 hover:text-gray-300 text-sm transition-colors">
              ← 返回首页
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: '#0A0A0A' }}>
        <div className="text-gray-400">加载中...</div>
      </div>
    }>
      <LoginForm />
    </Suspense>
  )
}
