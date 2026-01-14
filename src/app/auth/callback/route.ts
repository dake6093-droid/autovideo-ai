import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const error = requestUrl.searchParams.get('error')
  const errorDescription = requestUrl.searchParams.get('error_description')
  const redirectTo = requestUrl.searchParams.get('redirect_to') || '/app/videos'

  // 处理 OAuth 错误
  if (error) {
    console.error('OAuth error:', error, errorDescription)
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(errorDescription || error)}`, requestUrl.origin)
    )
  }

  if (code) {
    try {
      const cookieStore = await cookies()

      // 创建服务端客户端处理回调
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
      const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

      const supabase = createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          storage: {
            getItem: (key: string) => {
              const cookie = cookieStore.get(key)?.value
              return cookie ?? null
            },
            setItem: (key: string, value: string) => {
              cookieStore.set({
                name: key,
                value,
                sameSite: 'lax',
                secure: process.env.NODE_ENV === 'production',
                httpOnly: true,
                maxAge: 60 * 60 * 24 * 365,
                path: '/',
              })
            },
            removeItem: (key: string) => {
              cookieStore.delete(key)
            },
          },
        },
      })

      // 交换 code 为 session
      const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)

      if (exchangeError) {
        console.error('Exchange code error:', exchangeError)
        return NextResponse.redirect(
          new URL(`/login?error=${encodeURIComponent('登录失败，请重试')}`, requestUrl.origin)
        )
      }

      if (!data.session) {
        console.error('No session returned after exchange')
        return NextResponse.redirect(
          new URL(`/login?error=${encodeURIComponent('未能获取会话信息')}`, requestUrl.origin)
        )
      }

      console.log('OAuth callback success, user:', data.session.user.email)
    } catch (err) {
      console.error('OAuth callback exception:', err)
      return NextResponse.redirect(
        new URL(`/login?error=${encodeURIComponent('登录处理失败')}`, requestUrl.origin)
      )
    }
  }

  // 重定向到目标页面
  const response = NextResponse.redirect(new URL(redirectTo, requestUrl.origin))

  // 确保cookie被正确设置
  response.cookies.set('supabase-auth-initialized', 'true', {
    maxAge: 60,
    path: '/',
  })

  return response
}
