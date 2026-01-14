-- ============================================================
-- Migration 024: 简化积分计算 - 固定价格
-- ============================================================
--
-- 新定价规则：
-- - 角色创建：固定 60 积分
-- - 视频创建：10秒 150 积分，15秒 200 积分
-- - 不分方向和尺寸
--
-- ============================================================

-- 1. 更新 calculate_video_cost 函数 - 简化为固定价格
CREATE OR REPLACE FUNCTION public.calculate_video_cost(
    p_duration INT DEFAULT 10,
    p_orientation TEXT DEFAULT 'landscape',  -- 不再使用，保留参数兼容性
    p_size TEXT DEFAULT 'large'               -- 不再使用，保留参数兼容性
)
RETURNS INT AS $$
BEGIN
    -- 新定价：10秒 = 150积分，15秒 = 200积分
    -- 其他时长按比例计算：每秒 15 积分
    RETURN LEAST(p_duration * 15, 200);  -- 最多200积分（15秒）
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. 更新 pricing_rules 表的默认值（可选）
INSERT INTO public.pricing_rules (name, description, is_active, base_cost_per_second, orientation_multiplier, size_multiplier)
VALUES (
    'simple_pricing',
    '简化定价：10秒150积分，15秒200积分',
    true,
    15,  -- 每秒15积分
    '{"landscape": 1, "portrait": 1}'::jsonb,  -- 不再区分方向
    '{"large": 1, "small": 1}'::jsonb         -- 不再区分尺寸
)
ON CONFLICT (name) DO UPDATE SET
    is_active = true,
    base_cost_per_second = 15,
    orientation_multiplier = '{"landscape": 1, "portrait": 1}'::jsonb,
    size_multiplier = '{"large": 1, "small": 1}'::jsonb,
    updated_at = NOW();

-- ============================================================
-- Migration 024 完成
-- ============================================================
