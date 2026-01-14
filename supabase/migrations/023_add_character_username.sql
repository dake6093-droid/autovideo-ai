-- ============================================================
-- Migration 23: 添加角色用户名字段
-- ============================================================

-- 添加 username 字段
ALTER TABLE public.characters
ADD COLUMN IF NOT EXISTS username TEXT DEFAULT '';

-- 添加注释
COMMENT ON COLUMN public.characters.username IS '云雾角色用户名';

-- 创建索引以提高查询性能
CREATE INDEX IF NOT EXISTS idx_characters_username ON public.characters (username);

-- ============================================================
-- Migration 23 完成
-- ============================================================
