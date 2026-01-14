import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

/**
 * 合并 Tailwind CSS 类名
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * 生成幂等键
 * 格式: {user_id}:{action}:{timestamp}:{random}
 */
export function generateIdempotencyKey(
  userId: string,
  action: string,
  additional?: string
): string {
  const timestamp = Date.now()
  const random = Math.random().toString(36).substring(2, 15)
  const base = `${userId}:${action}:${timestamp}:${random}`
  return additional ? `${base}:${additional}` : base
}

/**
 * 格式化日期时间
 */
export function formatDateTime(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return d.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * 格式化积分显示
 */
export function formatCredits(amount: number): string {
  return amount.toLocaleString('zh-CN')
}

/**
 * 获取任务状态显示文本
 */
export function getTaskStatusText(status: string): string {
  const statusMap: Record<string, string> = {
    pending: '等待中',
    processing: '处理中',
    completed: '已完成',
    failed: '失败',
  }
  return statusMap[status] || status
}

/**
 * 获取任务状态颜色
 */
export function getTaskStatusColor(status: string): string {
  const colorMap: Record<string, string> = {
    pending: 'text-text-tertiary',
    processing: 'text-warning',
    completed: 'text-success',
    failed: 'text-error',
  }
  return colorMap[status] || 'text-text-secondary'
}
