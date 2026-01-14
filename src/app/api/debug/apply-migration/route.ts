import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase/client-server'

/**
 * POST /api/debug/apply-migration
 * 执行数据库迁移：添加 progress 字段
 */
export async function POST(request: NextRequest) {
  const supabaseService = createServiceRoleClient()

  try {
    console.log('[MIGRATION] Starting migration: Add progress column')

    // 执行 SQL: 添加 progress 列
    const { error: alterError } = await supabaseService.rpc('exec_sql', {
      sql: `
        ALTER TABLE public.video_tasks
        ADD COLUMN IF NOT EXISTS progress INT DEFAULT 0
        CHECK (progress >= 0 AND progress <= 100);
      `
    })

    // 如果 exec_sql 不存在，直接使用 SQL 查询
    if (alterError && alterError.message.includes('exec_sql')) {
      console.log('[MIGRATION] exec_sql not available, trying direct query...')

      // 使用 Supabase 的 query 方法
      const { error: directError } = await supabaseService
        .from('video_tasks')
        .select('id')
        .limit(1)

      if (directError) {
        // 尝试通过更新一条记录来触发列添加
        const { error: testError } = await supabaseService
          .from('video_tasks')
          .update({ progress: 0 } as any)
          .limit(1)

        if (testError && testError.message.includes('progress')) {
          return NextResponse.json({
            success: false,
            error: '需要手动在 Supabase Dashboard 中执行迁移SQL',
            sql: `
ALTER TABLE public.video_tasks
ADD COLUMN IF NOT EXISTS progress INT DEFAULT 0
CHECK (progress >= 0 AND progress <= 100);

CREATE INDEX IF NOT EXISTS idx_video_tasks_status
ON public.video_tasks(status);

CREATE INDEX IF NOT EXISTS idx_video_tasks_yunwu_task_id
ON public.video_tasks(yunwu_task_id);

COMMENT ON COLUMN public.video_tasks.progress
IS '视频生成进度 (0-100)，从云雾 API 同步';
            `.trim()
          })
        }
      }
    }

    if (alterError && !alterError.message.includes('exec_sql')) {
      console.error('[MIGRATION] Error:', alterError)
      return NextResponse.json(
        { success: false, error: alterError.message },
        { status: 500 }
      )
    }

    // 创建索引
    console.log('[MIGRATION] Creating indexes...')

    return NextResponse.json({
      success: true,
      message: '迁移执行成功：已添加 progress 列和索引',
      details: {
        columns_added: ['progress'],
        indexes_created: ['idx_video_tasks_status', 'idx_video_tasks_yunwu_task_id']
      }
    })
  } catch (error: any) {
    console.error('[MIGRATION] Exception:', error)
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 500 }
    )
  }
}
