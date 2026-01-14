-- ============================================================
-- Migration 29: 修复 project_shots 表的 aspect_ratio 约束
-- ============================================================

-- 删除旧的约束
ALTER TABLE public.project_shots DROP CONSTRAINT IF EXISTS project_shots_aspect_ratio_check;

-- 重新添加正确的约束
ALTER TABLE public.project_shots
  ADD CONSTRAINT project_shots_aspect_ratio_check
  CHECK (aspect_ratio IN ('16:9', '9:16', '1:1'));

-- ============================================================
-- Migration 29 完成
-- ============================================================
