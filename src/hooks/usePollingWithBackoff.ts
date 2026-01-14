/**
 * 指数退避轮询 Hook
 *
 * 策略：
 * - 初始间隔: 3 秒
 * - 每次轮询后间隔翻倍 (3s → 6s → 12s → 24s → 30s)
 * - 最大间隔: 30 秒
 * - 当没有待处理任务时，重置间隔
 */

import { useEffect, useRef } from 'react'

interface PollingOptions<T> {
  // 获取待处理项列表的函数
  getPendingItems: () => T[]
  // 判断项是否处于待处理状态的函数
  isPending: (item: T) => boolean
  // 轮询单个项的回调函数
  pollItem: (item: T) => Promise<void>
  // 可选：轮询错误回调
  onError?: (item: T, error: unknown) => void
}

export function usePollingWithBackoff<T>({
  getPendingItems,
  isPending,
  pollItem,
  onError,
}: PollingOptions<T>) {
  const intervalRef = useRef<NodeJS.Timeout | null>(null)
  const currentDelayRef = useRef(3000) // 初始 3 秒
  const pollCountRef = useRef(0)

  useEffect(() => {
    const scheduleNextPoll = () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }

      intervalRef.current = setTimeout(async () => {
        const pendingItems = getPendingItems().filter(isPending)

        // 如果没有待处理项，重置轮询状态
        if (pendingItems.length === 0) {
          pollCountRef.current = 0
          currentDelayRef.current = 3000
          scheduleNextPoll()
          return
        }

        // 轮询所有待处理项
        for (const item of pendingItems) {
          try {
            await pollItem(item)
          } catch (err) {
            onError?.(item, err)
          }
        }

        // 指数退避：每次轮询后增加延迟
        pollCountRef.current++
        if (pollCountRef.current > 0) {
          // 延迟翻倍，但不超过 30 秒
          currentDelayRef.current = Math.min(
            currentDelayRef.current * 2,
            30000
          )
        }

        // 安排下一次轮询
        scheduleNextPoll()
      }, currentDelayRef.current)
    }

    scheduleNextPoll()

    return () => {
      if (intervalRef.current) {
        clearTimeout(intervalRef.current)
      }
    }
  }, [getPendingItems, isPending, pollItem, onError])
}
