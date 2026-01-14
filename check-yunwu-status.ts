import { queryTask } from './src/lib/yunwu/api'

async function checkYunwuStatus() {
  const taskId = 'sora-2:2486501a-adbc-43a4-98d9-74e15a1c6677'

  console.log(`🔍 查询云雾任务状态: ${taskId}\n`)

  try {
    const result = await queryTask(taskId)

    console.log('✅ 云雾API返回结果:')
    console.log(JSON.stringify(result, null, 2))

    console.log('\n📊 状态解析:')
    console.log(`状态: ${result.status}`)
    console.log(`进度: ${result.progress || 0}%`)
    console.log(`视频URL: ${result.detail?.video_url || '未完成'}`)
    console.log(`错误信息: ${result.detail?.error_message || '无'}`)

  } catch (error) {
    console.error('❌ 查询失败:', error)
  }
}

checkYunwuStatus()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
