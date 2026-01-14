import { queryTask } from './src/lib/yunwu/api'

async function checkSpecificVideo() {
  const taskId = 'sora-2:6f91f8e0-e3f3-4122-8a8a-e9e53c099425'

  console.log(`🔍 查询云雾任务: ${taskId}\n`)

  try {
    const result = await queryTask(taskId)

    console.log('✅ 云雾API返回结果:')
    console.log(JSON.stringify(result, null, 2))

    console.log('\n📊 关键信息:')
    console.log(`状态: ${result.status}`)
    console.log(`进度: ${result.progress || 0}%`)
    console.log(`顶层 video_url: ${result.video_url || '❌ 无'}`)
    console.log(`detail.url: ${result.detail?.url || '❌ 无'}`)
    console.log(`detail.video_url: ${result.detail?.video_url || '❌ 无'}`)

  } catch (error) {
    console.error('❌ 查询失败:', error)
  }
}

checkSpecificVideo()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
