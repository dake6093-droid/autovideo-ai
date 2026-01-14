-- ============================================================
-- Migration 9: 财务追踪字段 + 数据库级别去重（P0-2 修正 2+4）
-- ============================================================

-- 1. 添加财务追踪字段（独立于 status 字符串状态）
ALTER TABLE public.video_tasks
ADD COLUMN IF NOT EXISTS charged_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS released_at TIMESTAMPTZ;

COMMENT ON COLUMN public.video_tasks.charged_at IS '积分扣减时间（capture 完成时间），NULL 表示未扣费';
COMMENT ON COLUMN public.video_tasks.released_at IS '积分释放时间（release 完成时间），NULL 表示未释放';

-- 2. 添加云雾提交追踪字段
ALTER TABLE public.video_tasks
ADD COLUMN IF NOT EXISTS submit_started_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS submit_attempts INT DEFAULT 0;

COMMENT ON COLUMN public.video_tasks.submit_started_at IS '云雾 API 提交开始时间（用于防止重复提交）';
COMMENT ON COLUMN public.video_tasks.submit_attempts IS '云雾 API 提交重试次数（限制最多 3 次）';

-- 3. 统一状态机命名（queued/running/succeeded/failed/canceled）
ALTER TABLE public.video_tasks
DROP CONSTRAINT IF EXISTS video_tasks_status_check;

ALTER TABLE public.video_tasks
ADD CONSTRAINT video_tasks_status_check
CHECK (status IN (
    'queued',      -- 初始状态，排队中（替代 pending/reserved）
    'running',     -- 云雾处理中（替代 processing）
    'succeeded',   -- 云雾成功完成（替代 completed）
    'failed',      -- 云雾失败（保持不变）
    'canceled'     -- 用户取消（新增）
));

COMMENT ON COLUMN public.video_tasks.status IS '
统一状态机（P0-2 修正版）：
queued: 积分已预留，排队等待提交云雾
running: 云雾 API 正在处理
succeeded: 云雾成功完成，等待扣费
failed: 云雾失败，积分已释放
canceled: 用户主动取消

财务状态（独立字段）：
charged_at IS NOT NULL → 已扣费
released_at IS NOT NULL → 已释放
两者都 NULL → 积分预留中
';

-- 4. 添加唯一约束防止重复任务（数据库级别去重）
-- 注意：先清理可能的重复数据（如果有）
DELETE FROM public.video_tasks
WHERE id IN (
    SELECT id FROM (
        SELECT id, ROW_NUMBER() OVER (
            PARTITION BY user_id, idempotency_key
            ORDER BY created_at DESC
        ) as row_num
        FROM public.video_tasks
    ) t
    WHERE row_num > 1
);

-- 创建唯一索引（如果不存在）
CREATE UNIQUE INDEX IF NOT EXISTS video_tasks_user_idempotency_key_idx
ON public.video_tasks (user_id, idempotency_key);

-- 5. 添加 submit_started_at 索引（用于快速查找正在提交的任务）
CREATE INDEX IF NOT EXISTS video_tasks_submit_started_at_idx
ON public.video_tasks (submit_started_at)
WHERE submit_started_at IS NOT NULL;

-- 6. 添加财务字段索引（用于查询扣费/释放状态）
CREATE INDEX IF NOT EXISTS video_tasks_charged_at_idx
ON public.video_tasks (charged_at)
WHERE charged_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS video_tasks_released_at_idx
ON public.video_tasks (released_at)
WHERE released_at IS NOT NULL;

-- 7. 迁移现有数据的 status（如果已有数据）
UPDATE public.video_tasks
SET status = CASE
    WHEN status = 'pending' THEN 'queued'
    WHEN status = 'reserved' THEN 'queued'
    WHEN status = 'submitting_to_yunwu' THEN 'queued'
    WHEN status = 'processing' THEN 'running'
    WHEN status = 'completed' THEN 'succeeded'
    WHEN status = 'captured' THEN 'succeeded'
    ELSE status
END
WHERE status IN ('pending', 'reserved', 'submitting_to_yunwu', 'processing', 'completed', 'captured');

-- 8. 迁移现有数据的财务状态（如果已完成，标记为已扣费）
UPDATE public.video_tasks
SET charged_at = COALESCE(updated_at, created_at)
WHERE status = 'succeeded' AND charged_at IS NULL;

-- 9. 迁移现有数据的提交记录（如果有 yunwu_task_id，说明已提交）
UPDATE public.video_tasks
SET submit_started_at = created_at,
    submit_attempts = CASE WHEN yunwu_task_id IS NOT NULL THEN 1 ELSE 0 END
WHERE submit_started_at IS NULL;
