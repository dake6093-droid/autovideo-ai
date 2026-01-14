import { createServiceRoleClient } from './client-server'

/**
 * 手动更新视频任务状态（用于调试）
 */
async function updateVideoTask(
  taskId: string,
  updates: {
    status?: string
    result_video_url?: string
    progress?: number
  }
) {
  const supabase = createServiceRoleClient()

  const { data, error } = await supabase
    .from('video_tasks')
    .update(updates)
    .eq('id', taskId)
    .select()
    .single()

  if (error) {
    console.error('Update failed:', error)
    throw error
  }

  console.log('Updated successfully:', data)
  return data
}

// 查找有 yunwu_task_id 的任务
async function findTaskByYunwuId(yunwuTaskId: string) {
  const supabase = createServiceRoleClient()

  const { data, error } = await supabase
    .from('video_tasks')
    .select('*')
    .eq('yunwu_task_id', yunwuTaskId)
    .single()

  if (error) {
    console.error('Find failed:', error)
    return null
  }

  return data
}

export { updateVideoTask, findTaskByYunwuId }
