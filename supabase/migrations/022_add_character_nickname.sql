-- ============================================================
-- Migration 22: 添加角色昵称字段
-- ============================================================

-- 添加 nickname 字段
ALTER TABLE public.characters
ADD COLUMN IF NOT EXISTS nickname TEXT DEFAULT '';

-- 添加注释
COMMENT ON COLUMN public.characters.nickname IS '角色昵称，用户自定义以便识别';

-- 创建索引以提高查询性能
CREATE INDEX IF NOT EXISTS idx_characters_nickname ON public.characters (nickname);

-- ============================================================
-- Migration 22 完成
-- ============================================================
