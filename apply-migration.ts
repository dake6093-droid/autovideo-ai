// 直接使用 Supabase SQL API 执行迁移
const SUPABASE_URL = 'https://exrxvivxslosbworphfr.supabase.co'
const SUPABASE_KEY = 'sb_secret_FBjwa_fjRuHZ1sbwXx-1Kg_foJgMw2Z'

const SQL = `
-- 添加 progress 列
ALTER TABLE public.video_tasks
ADD COLUMN IF NOT EXISTS progress INT DEFAULT 0
CHECK (progress >= 0 AND progress <= 100);

-- 创建索引
CREATE INDEX IF NOT EXISTS idx_video_tasks_status
ON public.video_tasks(status);

CREATE INDEX IF NOT EXISTS idx_video_tasks_yunwu_task_id
ON public.video_tasks(yunwu_task_id);

-- 添加注释
COMMENT ON COLUMN public.video_tasks.progress
IS '视频生成进度 (0-100)，从云雾 API 同步';
`

async function applyMigration() {
  console.log('🔧 应用数据库迁移：添加 progress 列\n')

  try {
    // 使用 Supabase SQL API
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/exec_sql`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
      },
      body: JSON.stringify({ sql: SQL })
    })

    if (response.ok) {
      const result = await response.json()
      console.log('✅ 迁移成功!')
      console.log('结果:', result)
      return
    }

    const errorText = await response.text()

    // 如果 exec_sql 不存在，尝试使用 query 方法
    if (response.status === 404 || errorText.includes('function exec_sql')) {
      console.log('⚠️  exec_sql 函数不存在')
      console.log('\n📝 请在 Supabase Dashboard 中执行以下 SQL:\n')
      console.log(SQL)
      console.log('\n🔗 Dashboard: https://supabase.com/dashboard/project/exrxvivxslosbworphfr/editor')
      return
    }

    console.error('❌ 迁移失败:', response.status, errorText)

  } catch (error: any) {
    console.error('❌ 错误:', error.message)
    console.log('\n📝 请在 Supabase Dashboard 中手动执行以下 SQL:\n')
    console.log(SQL)
    console.log('\n🔗 Dashboard: https://supabase.com/dashboard/project/exrxvivxslosbworphfr/editor')
  }
}

applyMigration()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
