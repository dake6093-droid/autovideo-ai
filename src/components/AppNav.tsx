'use client'

import { useEffect, useState, useRef } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client-browser'

interface CreditsInfo {
  balance: number
  reserved: number
  available: number
}

interface AppNavProps {
  activePage?: 'characters' | 'videos' | 'projects'
}

export default function AppNav({ activePage }: AppNavProps) {
  const [user, setUser] = useState<any>(null)
  const [credits, setCredits] = useState<CreditsInfo | null>(null)
  const [creditsLoading, setCreditsLoading] = useState(true)
  const [showUserMenu, setShowUserMenu] = useState(false)
  const [loading, setLoading] = useState(true)
  const userMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetchUserData()
  }, [])

  // 点击外部关闭用户菜单
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setShowUserMenu(false)
      }
    }

    if (showUserMenu) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [showUserMenu])

  const fetchUserData = async () => {
    try {
      setCreditsLoading(true)
      const supabase = createClient()
      const { data: { user: userData }, error } = await supabase.auth.getUser()

      if (error) {
        console.error('Auth error:', error)
        setUser(null)
        setLoading(false)
        setCreditsLoading(false)
        return
      }

      setUser(userData)
      setLoading(false)

      if (userData) {
        try {
          const creditsRes = await fetch('/api/credits')
          const creditsData = await creditsRes.json()
          if (creditsData.success) {
            setCredits(creditsData.data)
          }
        } catch (creditsErr) {
          console.error('Failed to fetch credits:', creditsErr)
        } finally {
          setCreditsLoading(false)
        }
      } else {
        setCreditsLoading(false)
      }
    } catch (err) {
      console.error('Failed to fetch user data:', err)
      setLoading(false)
      setCreditsLoading(false)
    }
  }

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    window.location.href = '/login'
  }

  const getNavLinkClass = (page: string) => {
    return `hover:text-violet-400 transition-colors md:px-4 block text-sm ${
      activePage === page ? 'text-violet-400 font-semibold' : 'text-gray-400'
    }`
  }

  return (
    <nav className="sticky top-0 z-50 w-full backdrop-blur-2xl bg-black/10 border-b border-white/5">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative flex flex-wrap items-center justify-between gap-6 py-4 md:gap-0">
          <div className="relative z-20 flex w-full justify-between md:px-0 lg:w-fit">
            <Link href="/" className="flex items-center space-x-3 group">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 to-cyan-500 flex items-center justify-center shadow-lg shadow-violet-500/20 transition-all duration-300 group-hover:shadow-xl group-hover:shadow-violet-500/40 group-hover:scale-105">
                <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <span className="text-2xl font-bold bg-gradient-to-r from-violet-400 via-cyan-400 to-pink-400 bg-clip-text text-transparent animate-gradient bg-[length:200%_auto]">
                AutoVideo AI
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-6">
            <div className="hidden md:flex text-gray-300 lg:w-auto lg:pr-4">
              <div className="flex gap-6 text-sm font-medium">
                <Link href="/app/characters" className={getNavLinkClass('characters')}>
                  角色管理
                </Link>
                <Link href="/app/videos" className={getNavLinkClass('videos')}>
                  视频生成
                </Link>
                <Link href="/app/projects" className={getNavLinkClass('projects')}>
                  项目管理
                </Link>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center gap-4">
                {/* 积分骨架屏 */}
                <div className="hidden sm:flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 border border-white/10 animate-pulse">
                  <span className="w-2 h-2 rounded-full bg-white/20"></span>
                  <span className="text-xs text-white/40">积分</span>
                  <span className="text-sm font-bold text-white/20 font-mono">---</span>
                </div>
                {/* 用户头像骨架屏 */}
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/10 animate-pulse">
                  <div className="w-8 h-8 rounded-full bg-white/10"></div>
                  <div className="w-4 h-4 rounded bg-white/10"></div>
                </div>
              </div>
            ) : user ? (
              <div className="flex items-center gap-4">
                {creditsLoading || !credits ? (
                  <div className="hidden sm:flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 border border-white/10 animate-pulse">
                    <span className="w-2 h-2 rounded-full bg-white/20"></span>
                    <span className="text-xs text-white/40">积分</span>
                    <span className="text-sm font-bold text-white/20 font-mono">---</span>
                  </div>
                ) : (
                  <div className="hidden sm:flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 border border-white/10 backdrop-blur-sm hover:bg-white/10 hover:border-violet-500/30 transition-all duration-300 group">
                    <span className="w-2 h-2 rounded-full bg-gradient-to-r from-violet-500 to-cyan-500 animate-pulse shadow-lg shadow-violet-500/50"></span>
                    <span className="text-xs text-gray-400">积分</span>
                    <span className="text-sm font-bold text-white font-mono group-hover:text-violet-300 transition-colors">
                      {credits.available.toLocaleString()}
                    </span>
                  </div>
                )}

                <div ref={userMenuRef} className="relative">
                  <button
                    onClick={() => setShowUserMenu(!showUserMenu)}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 transition-all duration-300 border border-white/10 hover:border-violet-500/30 backdrop-blur-sm"
                  >
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-violet-500/20">
                      <span className="text-white text-xs font-bold">
                        {user?.email?.charAt(0)?.toUpperCase() || user?.user_metadata?.name?.charAt(0)?.toUpperCase() || '用'}
                      </span>
                    </div>
                    <svg className={`w-4 h-4 text-gray-400 transition-transform duration-300 ${showUserMenu ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>

                  {showUserMenu && (
                    <div className="absolute right-0 mt-3 w-52 rounded-2xl bg-[#1A1A1A] backdrop-blur-xl border border-white/10 p-2 shadow-2xl shadow-black/50 z-50 animate-in fade-in slide-in-from-top-2 duration-200">
                      <div className="px-4 py-3 mb-2 border-b border-white/10">
                        <p className="text-sm font-medium text-white truncate">
                          {user?.email || user?.user_metadata?.name || '用户'}
                        </p>
                        <div className="flex items-center gap-2 mt-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-violet-500 animate-pulse"></span>
                          <p className="text-xs text-gray-400">
                            <span className="text-gray-500">可用积分:</span>{' '}
                            <span className="font-mono text-violet-300 font-semibold">
                              {credits?.available?.toLocaleString() || 0}
                            </span>
                          </p>
                        </div>
                      </div>
                      <Link
                        href="/app/profile"
                        className="flex items-center gap-3 px-4 py-2.5 text-sm text-gray-300 hover:text-white hover:bg-white/5 rounded-xl transition-all duration-200 group"
                      >
                        <svg className="w-4 h-4 text-gray-500 group-hover:text-violet-400 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                        </svg>
                        个人中心
                      </Link>
                      <button
                        onClick={handleLogout}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-300 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-all duration-200 group"
                      >
                        <svg className="w-4 h-4 text-gray-500 group-hover:text-red-400 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                        </svg>
                        退出登录
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-0">
                <Link href="/login" className="btn-primary sm:w-max">
                  <span className="text-sm">登录</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>
  )
}
