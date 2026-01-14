/**
 * Supabase Client 统一导出
 *
 * 注意：此文件仅用于类型导出和向后兼容
 * 实际使用时请导入专用模块：
 * - 浏览器组件: import { createClient } from '@/lib/supabase/client-browser'
 * - 服务端组件: import { createSupabaseServer } from '@/lib/supabase/client-server'
 * - Service Role: import { createServiceRoleClient } from '@/lib/supabase/client-server'
 */

// 重新导出浏览器客户端
export { createClient } from './client-browser'

// 重新导出服务端客户端
export { createSupabaseServer, createServiceRoleClient } from './client-server'
