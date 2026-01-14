import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'
import path from 'path'

dotenv.config({ path: path.join(process.cwd(), '.env.local') })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { autoRefreshToken: false, persistSession: false },
  global: {
    fetch: (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(60000) })
  }
})

async function checkVideos() {
  console.log('🔍 检查数据库中的视频记录...\n')

  const { data, error } = await supabase
    .from('video_tasks')
    .select('id, status, prompt, created_at')
    .order('created_at', { ascending: false })
    .limit(20)

  if (error) {
    console.error('❌ 查询失败:', error.message)
    return
  }

  if (!data || data.length === 0) {
    console.log('📭 数据库中没有视频记录')
    return
  }

  console.log(`✅ 数据库中有 ${data.length} 个视频记录:\n`)

  data.forEach((video, index) => {
    const date = new Date(video.created_at).toLocaleString('zh-CN')
    console.log(`${index + 1}. [${video.status}] ${video.prompt?.substring(0, 40)}...`)
    console.log(`   创建时间: ${date}`)
    console.log(`   ID: ${video.id}\n`)
  })
}

checkVideos()
  .then(() => process.exit(0))
  .catch(err => {
    console.error(err)
    process.exit(1)
  })
