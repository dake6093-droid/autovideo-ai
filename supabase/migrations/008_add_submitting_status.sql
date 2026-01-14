-- ============================================================
-- Migration 8: 添加 submitting_to_yunwu 状态（P0-2 修正）
-- ============================================================

-- 修改 video_tasks 表的状态约束
-- 添加 submitting_to_yunwu 中间态，防止重复调用云雾 API
ALTER TABLE public.video_tasks
DROP CONSTRAINT IF EXISTS video_tasks_status_check;

ALTER TABLE public.video_tasks
ADD CONSTRAINT video_tasks_status_check
CHECK (status IN (
    'pending',              -- 初始状态
    'reserved',             -- 积分已预留
    'submitting_to_yunwu',  -- 正在提交到云雾（新增）
    'processing',           -- 云雾处理中
    'completed',            -- 完成
    'failed',               -- 失败
    'captured'              -- 积分已扣减
));

-- 添加注释
COMMENT ON COLUMN public.video_tasks.status IS '
状态机流程：
pending → reserved (积分预留)
reserved → submitting_to_yunwu (开始提交云雾)
submitting_to_yunwu → processing (云雾已接收)
processing → completed/failed (云雾完成)
completed → captured (积分已扣减)
';
