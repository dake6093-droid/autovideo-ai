/**
 * 数据库类型定义
 * 与 Supabase schema 保持一致
 */

// 角色表
export interface Character {
  id: string
  user_id: string
  name: string
  description?: string
  image_url?: string
  yunwu_character_id?: string
  yunwu_training_status?: 'pending' | 'processing' | 'completed' | 'failed'
  yunwu_training_error?: string
  created_at: string
  updated_at: string
}

// 视频任务表
export interface VideoTask {
  id: string
  user_id: string
  character_id: string
  script: string
  status: 'pending' | 'processing' | 'completed' | 'failed'
  video_url?: string
  error_message?: string
  cost: number
  created_at: string
  updated_at: string
}

// 积分账户表
export interface CreditAccount {
  user_id: string
  balance: number
  reserved: number
  created_at: string
  updated_at: string
}

// 积分流水表
export interface CreditTransaction {
  id: string
  user_id: string
  idempotency_key: string
  type: 'topup' | 'reserve' | 'capture' | 'release'
  amount: number
  balance_after: number
  reserved_after: number
  reference_type?: string
  reference_id?: string
  status: 'pending' | 'completed'
  completed_at?: string
  created_at: string
}

// RPC 函数返回类型
export interface RPCResponse<T = any> {
  success: boolean
  data?: T
  error?: string
  message?: string
}

// create_character 参数
export interface CreateCharacterParams {
  name: string
  description?: string
  image_url?: string
}

// create_video_task 参数（service_role only）
export interface CreateVideoTaskParams {
  user_id: string
  character_id: string
  script: string
  cost: number
}

// reserve_credits 参数
export interface ReserveCreditsParams {
  cost: number
  reference_type: string
  reference_id: string
  idempotency_key: string
}

// capture_credits/release_credits 参数
export interface CaptureReleaseCreditsParams {
  reference_type: string
  reference_id: string
  idempotency_key: string
}
