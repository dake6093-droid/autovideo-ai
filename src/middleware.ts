import { createServerClient as createSSRServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(req: NextRequest) {
  // 检查环境变量是否配置
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    // 未配置时，对于 /app/* 路由显示友好错误页面
    if (req.nextUrl.pathname.startsWith('/app')) {
      return NextResponse.rewrite(new URL('/not-configured', req.url))
    }

    // 其他路由正常处理（首页等）
    return NextResponse.next()
  }

  const res = NextResponse.next()

  const supabase = createSSRServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return req.cookies.get(name)?.value
        },
        set(name: string, value: string, options: any) {
          res.cookies.set({
            name,
            value,
            ...options,
          })
        },
        remove(name: string, options: any) {
          res.cookies.set({
            name,
            value: '',
            ...options,
            maxAge: 0,
          })
        },
      },
    }
  )

  // 获取当前用户并自动刷新session
  const { data: { session } } = await supabase.auth.getSession()

  // 如果session存在且即将过期（30分钟内），自动刷新
  if (session) {
    const expiresAt = session.expires_at ? session.expires_at * 1000 : 0
    const now = Date.now()
    const timeUntilExpiry = expiresAt - now

    // 如果剩余时间少于30分钟，自动刷新token
    if (timeUntilExpiry < 30 * 60 * 1000 && timeUntilExpiry > 0) {
      await supabase.auth.refreshSession()
    }
  }

  const { pathname } = req.nextUrl

  // /status 和 /auth/callback 路由无需登录即可访问
  if (pathname === '/status' || pathname.startsWith('/auth/callback')) {
    return res
  }

  // 检查是否访问 /app/* 路由
  const isAppRoute = pathname.startsWith('/app')

  // 如果访问 /app/* 但未登录，重定向到登录页
  if (isAppRoute && !session) {
    const redirectUrl = new URL('/login', req.url)
    redirectUrl.searchParams.set('redirect', pathname)
    return NextResponse.redirect(redirectUrl)
  }

  // 已登录用户也可以访问首页（营销页面），不强制重定向
  // 移除之前的自动重定向逻辑

  return res
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
