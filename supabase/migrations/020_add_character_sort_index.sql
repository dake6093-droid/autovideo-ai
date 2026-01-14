-- Add sort_index field to characters table for drag-and-drop ordering
-- This allows users to reorder their custom characters

-- Add the sort_index column
ALTER TABLE public.characters
ADD COLUMN IF NOT EXISTS sort_index INT NOT NULL DEFAULT 0;

-- Create index for better query performance
CREATE INDEX IF NOT EXISTS idx_characters_user_sort ON public.characters (user_id, sort_index);

-- Update existing characters to have sequential sort_index based on created_at
-- This ensures existing data has proper ordering
WITH numbered_characters AS (
  SELECT
    id,
    user_id,
    ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at) - 1 AS row_num
  FROM public.characters
)
UPDATE public.characters c
SET sort_index = nc.row_num
FROM numbered_characters nc
WHERE c.id = nc.id;

-- Add comment
COMMENT ON COLUMN public.characters.sort_index IS 'Display order for drag-and-drop sorting (0-based index)';
