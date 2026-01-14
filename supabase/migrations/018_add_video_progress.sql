-- 添加 video_tasks 表的 progress 字段
-- 用于跟踪云雾 API 返回的视频生成进度 (0-100)

ALTER TABLE public.video_tasks
ADD COLUMN IF NOT EXISTS progress INT DEFAULT 0 CHECK (progress >= 0 AND progress <= 100);

-- 添加索引以提高查询性能
CREATE INDEX IF NOT EXISTS idx_video_tasks_status ON public.video_tasks(status);
CREATE INDEX IF NOT EXISTS idx_video_tasks_yunwu_task_id ON public.video_tasks(yunwu_task_id);

-- 添加 comment 说明
COMMENT ON COLUMN public.video_tasks.progress IS '视频生成进度 (0-100)，从云雾 API 同步';
