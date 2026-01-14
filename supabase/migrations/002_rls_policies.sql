-- ============================================================
-- Migration 2: 行级安全策略（RLS）
-- ============================================================

ALTER TABLE public.credit_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;

-- 1. credit_accounts RLS
CREATE POLICY "Users can view own credit account"
    ON public.credit_accounts FOR SELECT
    USING (auth.uid() = user_id);

-- 2. credit_transactions RLS
CREATE POLICY "Users can view own transactions"
    ON public.credit_transactions FOR SELECT
    USING (auth.uid() = user_id);

-- 3. characters RLS
CREATE POLICY "Users can view own characters"
    ON public.characters FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own characters"
    ON public.characters FOR DELETE
    USING (auth.uid() = user_id);

-- 4. video_tasks RLS
CREATE POLICY "Users can view own video tasks"
    ON public.video_tasks FOR SELECT
    USING (auth.uid() = user_id);

-- 5. pricing_rules RLS
CREATE POLICY "All users can view pricing rules"
    ON public.pricing_rules FOR SELECT
    USING (is_active = true);

-- ============================================================
-- Migration 2 完成
-- ============================================================
