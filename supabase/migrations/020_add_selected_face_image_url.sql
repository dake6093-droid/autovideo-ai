-- ============================================================
-- Migration 20: 添加 selected_face_image_url 字段（如果不存在）
-- ============================================================

-- 添加 selected_face_image_url 字段（如果不存在）
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'characters'
        AND column_name = 'selected_face_image_url'
    ) THEN
        ALTER TABLE public.characters ADD COLUMN selected_face_image_url TEXT;
    END IF;
END $$;

-- ============================================================
-- Migration 20 完成
-- ============================================================
