import { createServerClient as createSSRServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'

/**
 * 服务端 Supabase 客户端
 * 用于 Server Components 和 Route Handlers
 */
export async function createSupabaseServer() {
  const cookieStore = await cookies()

  return createSSRServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value
        },
        set(name: string, value: string, options: any) {
          try {
            cookieStore.set({
              name,
              value,
              ...options,
            })
          } catch {
            // 在某些情况下（如Server Component），不能设置cookie
            // 忽略错误即可
          }
        },
        remove(name: string, options: any) {
          try {
            cookieStore.set({
              name,
              value: '',
              ...options,
              maxAge: 0,
            })
          } catch {
            // 在某些情况下（如Server Component），不能删除cookie
            // 忽略错误即可
          }
        },
      },
      // 增加超时配置和全局设置
      global: {
        headers: {
          // 增加超时时间到 30 秒
          'x-connect-timeout': '30000',
          'x-read-timeout': '30000',
        },
      },
      db: {
        schema: 'public',
      },
      auth: {
        // 自动刷新 token
        autoRefreshToken: true,
        // 持久化 session
        persistSession: true,
        // 检测 session 变化
        detectSessionInUrl: true,
      },
    }
  )
}

/**
 * Service Role 客户端（仅服务端）
 * 用于执行特权操作（如 Yunwu AI 回调）
 * ⚠️ 仅在受保护的服务端环境中使用
 */
export function createServiceRoleClient() {
  if (typeof window !== 'undefined') {
    throw new Error('Service role client cannot be used in browser')
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL

  console.log('[DEBUG] Creating service role client')
  console.log('[DEBUG] Supabase URL:', supabaseUrl)
  console.log('[DEBUG] Service Role Key exists:', !!serviceRoleKey)
  console.log('[DEBUG] Service Role Key length:', serviceRoleKey?.length)
  console.log('[DEBUG] Service Role Key prefix:', serviceRoleKey?.substring(0, 20))

  if (!serviceRoleKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set')
  }

  if (!supabaseUrl) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set')
  }

  try {
    const client = createSupabaseClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    )

    console.log('[DEBUG] Service role client created successfully')

    return client
  } catch (error) {
    console.error('[DEBUG] Failed to create service role client:', error)
    throw error
  }
}
