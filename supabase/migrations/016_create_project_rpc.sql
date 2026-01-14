-- ============================================================
-- Migration 016: 创建 create_project RPC 函数
-- ============================================================
--
-- 问题：新建项目页面调用 create_project RPC 函数失败
-- 原因：缺少 create_project RPC 函数定义
-- 解决：创建 create_project RPC 函数
--
-- ============================================================

CREATE OR REPLACE FUNCTION create_project(
    p_name TEXT,
    p_description TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_project_id UUID;
    v_now TIMESTAMPTZ := NOW();
    v_user_id UUID := auth.uid();
BEGIN
    -- 检查用户是否已登录
    IF v_user_id IS NULL THEN
        RETURN json_build_object(
            'success', false,
            'error', 'UNAUTHORIZED',
            'message', '用户未登录'
        );
    END IF;

    -- 验证项目名称
    IF p_name IS NULL OR trim(p_name) = '' THEN
        RETURN json_build_object(
            'success', false,
            'error', 'INVALID_NAME',
            'message', '项目名称不能为空'
        );
    END IF;

    -- 创建项目
    INSERT INTO public.projects (
        user_id,
        name,
        description,
        status,
        total_shots,
        completed_shots,
        failed_shots,
        created_at,
        updated_at
    )
    VALUES (
        v_user_id,
        trim(p_name),
        p_description,
        'active',
        0,
        0,
        0,
        v_now,
        v_now
    )
    RETURNING id INTO v_project_id;

    -- 返回结果
    RETURN json_build_object(
        'success', true,
        'data', json_build_object(
            'id', v_project_id,
            'name', trim(p_name),
            'description', p_description,
            'status', 'active',
            'created_at', v_now
        )
    );
END;
$$;

-- 添加注释
COMMENT ON FUNCTION public.create_project IS '
创建新项目

功能：
1. 创建一个新的项目
2. 自动设置初始状态为 active
3. 初始化统计字段为 0

参数：
- p_name: 项目名称（必填）
- p_description: 项目描述（可选）

返回：
- success: true/false
- data.id: 项目 ID
- data.name: 项目名称
- data.status: 状态
- error: 错误代码（如果失败）
- message: 错误信息（如果失败）

权限：
- 需要用户登录（auth.uid() 不能为 NULL）
- 自动将项目关联到当前用户
';

-- ============================================================
-- Migration 016 完成
-- ============================================================
