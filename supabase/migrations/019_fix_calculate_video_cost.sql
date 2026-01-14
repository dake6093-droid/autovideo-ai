-- ============================================================
-- Migration 019: 修正 calculate_video_cost 函数参数
-- ============================================================
--
-- 修正函数参数，使其与 API 调用一致
-- API 调用: p_duration, p_orientation, p_size
--

CREATE OR REPLACE FUNCTION public.calculate_video_cost(
    p_duration INT DEFAULT 10,
    p_orientation TEXT DEFAULT 'landscape',
    p_size TEXT DEFAULT 'large'
)
RETURNS INT AS $$
DECLARE
    v_pricing RECORD;
    v_orientation_mult NUMERIC;
    v_size_mult NUMERIC;
    v_cost INT;
BEGIN
    -- 获取定价规则
    SELECT * INTO v_pricing
    FROM public.pricing_rules
    WHERE is_active = true
    ORDER BY created_at DESC
    LIMIT 1;

    -- 如果没有定价规则，使用默认值
    IF NOT FOUND THEN
        v_pricing.base_cost_per_second := 5;
        v_pricing.orientation_multiplier := '{"landscape": 1.5, "portrait": 1}'::jsonb;
        v_pricing.size_multiplier := '{"large": 1.5, "small": 1}'::jsonb;
    END IF;

    -- 获取方向倍数
    v_orientation_mult := COALESCE(
        (v_pricing.orientation_multiplier ->> p_orientation)::NUMERIC,
        CASE p_orientation
            WHEN 'landscape' THEN 1.5
            WHEN 'portrait' THEN 1
            ELSE 1
        END
    );

    -- 获取尺寸倍数
    v_size_mult := COALESCE(
        (v_pricing.size_multiplier ->> p_size)::NUMERIC,
        CASE p_size
            WHEN 'large' THEN 1.5
            WHEN 'small' THEN 1
            ELSE 1
        END
    );

    -- 计算成本
    v_cost := CEIL(p_duration * v_pricing.base_cost_per_second * v_orientation_mult * v_size_mult);

    RETURN v_cost;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================
-- Migration 019 完成
-- ============================================================
