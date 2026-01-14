#!/usr/bin/env node

/**
 * 执行数据库迁移：添加 progress 列
 * 用法: node scripts/apply-migration.js
 */

const { createClient } = require('@supabase/supabase-js')
require('dotenv').config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !supabaseKey) {
  console.error('错误: 缺少 Supabase 环境变量')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseKey)

async function applyMigration() {
  try {
    console.log('[MIGRATION] 开始执行迁移: 添加 progress 列')

    // Supabase JS 客户端不支持直接执行 DDL SQL
    // 所以我们需要给出手动执行的指示
    console.log('\n========================================')
    console.log('请在 Supabase Dashboard 中执行以下 SQL:')
    console.log('========================================\n')

    const migrationSQL = `
-- 添加 progress 列
ALTER TABLE public.video_tasks
ADD COLUMN IF NOT EXISTS progress INT DEFAULT 0
CHECK (progress >= 0 AND progress <= 100);

-- 创建索引以提高查询性能
CREATE INDEX IF NOT EXISTS idx_video_tasks_status
ON public.video_tasks(status);

CREATE INDEX IF NOT EXISTS idx_video_tasks_yunwu_task_id
ON public.video_tasks(yunwu_task_id);

-- 添加注释
COMMENT ON COLUMN public.video_tasks.progress
IS '视频生成进度 (0-100)，从云雾 API 同步';
    `.trim()

    console.log(migrationSQL)
    console.log('\n========================================')
    console.log('或者访问: https://supabase.com/dashboard/project/exrxvivxslosbworphfr/sql/new')
    console.log('========================================\n')

    // 验证列是否已添加
    console.log('[MIGRATION] 验证 progress 列是否存在...')
    const { data, error } = await supabase
      .from('video_tasks')
      .select('id, progress')
      .limit(1)

    if (error) {
      if (error.message.includes('progress')) {
        console.log('❌ progress 列尚未添加，请在 Dashboard 中执行上述 SQL')
        process.exit(1)
      } else {
        console.error('验证失败:', error.message)
        process.exit(1)
      }
    }

    console.log('✅ progress 列已存在！迁移成功完成')
    process.exit(0)

  } catch (error) {
    console.error('迁移失败:', error.message)
    process.exit(1)
  }
}

applyMigration()
