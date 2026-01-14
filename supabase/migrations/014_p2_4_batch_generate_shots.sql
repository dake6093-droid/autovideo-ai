-- ============================================================
-- Migration 14: P2-4 批量生成分镜（并发控制 + 积分检查）
-- ============================================================
--
-- 功能：批量生成项目分镜
-- 限制：
--   1. 并发限制：最多 2 个分镜同时 running
--   2. 积分检查：生成前检查积分是否足够，不足则立即停止
--   3. 幂等性：使用 project_shot.id 作为 idempotency_key
--   4. ref_image_path 复用：不重复上传图片
--
-- 架构：
--   - 使用 P0-2 的 create_video_task RPC（service_role only）
--   - 创建 video_tasks 记录
--   - 关联 project_shots.last_task_id
--   - 异步调用云雾 API（由外部 worker 处理）
--

-- ============================================================
-- 1. 添加 project_shots.last_task_id 外键
-- ============================================================
ALTER TABLE public.project_shots
ADD COLUMN IF NOT EXISTS last_task_id UUID REFERENCES public.video_tasks(id) ON DELETE SET NULL;

-- ============================================================
-- 2. 创建 generate_project_shots_batch RPC
-- ============================================================
CREATE OR REPLACE FUNCTION public.generate_project_shots_batch(
    p_project_id UUID,
    p_shot_ids UUID[],
    p_user_id UUID DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_project public.projects%ROWTYPE;
    v_now TIMESTAMPTZ := NOW();
    v_running_count INT;
    v_total_cost INT;
    v_user_balance INT;
    v_reserved INT;
    v_available INT;
    v_shots_to_generate JSONB := '[]'::JSONB;
    v_generated_count INT := 0;
    v_skipped_count INT := 0;
    v_stopped_reason TEXT;
    v_shot RECORD;
    v_task_id UUID;
    v_idempotency_key TEXT;
    v_cost INT;
    v_ref_image_urls TEXT[];
BEGIN
    -- ============================================================
    -- 步骤 1: 验证项目存在并获取用户 ID
    -- ============================================================
    SELECT * INTO v_project
    FROM public.projects
    WHERE id = p_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN json_build_object(
            'success', false,
            'error', 'PROJECT_NOT_FOUND',
            'message', '项目不存在'
        );
    END IF;

    -- 权限检查：用户只能操作自己的项目
    IF p_user_id IS NOT NULL AND v_project.user_id != p_user_id THEN
        RETURN json_build_object(
            'success', false,
            'error', 'PERMISSION_DENIED',
            'message', '无权操作此项目'
        );
    END IF;

    -- ============================================================
    -- 步骤 2: 并发控制检查（最多 2 个 running）
    -- ============================================================
    SELECT COUNT(*) INTO v_running_count
    FROM public.project_shots
    WHERE project_id = p_project_id
      AND status = 'running';

    IF v_running_count >= 2 THEN
        RETURN json_build_object(
            'success', false,
            'error', 'MAX_CONCURRENCY',
            'message', '已有 2 个分镜正在生成中，请等待完成',
            'running_count', v_running_count
        );
    END IF;

    -- ============================================================
    -- 步骤 3: 查询待生成的分镜
    -- ============================================================
    FOR v_shot IN
        SELECT * FROM public.project_shots
        WHERE project_id = p_project_id
          AND id = ANY(p_shot_ids)
          AND status IN ('pending', 'queued')  -- 只能生成 pending 或 queued 状态的分镜
        ORDER BY shot_index ASC
    LOOP
        v_shots_to_generate := v_shots_to_generate || jsonb_build_object(
            'id', v_shot.id,
            'shot_index', v_shot.shot_index,
            'prompt', v_shot.prompt,
            'duration', v_shot.duration,
            'aspect_ratio', v_shot.aspect_ratio,
            'character_id', v_shot.character_id,
            'ref_image_path', v_shot.ref_image_path
        );
    END LOOP;

    IF jsonb_array_length(v_shots_to_generate) = 0 THEN
        RETURN json_build_object(
            'success', true,
            'data', json_build_object(
                'message', '没有可生成的分镜',
                'generated_count', 0,
                'skipped_count', 0
            )
        );
    END IF;

    -- ============================================================
    -- 步骤 4: 计算总成本并检查用户积分
    -- ============================================================
    v_total_cost := 0;
    FOR v_shot IN SELECT * FROM jsonb_to_recordset(v_shots_to_generate) AS x(
        id UUID,
        shot_index INT,
        prompt TEXT,
        duration INT,
        aspect_ratio TEXT,
        character_id UUID,
        ref_image_path TEXT
    )
    LOOP
        -- 计算单个分镜成本
        SELECT COALESCE(cost, 0) INTO v_cost
        FROM public.calculate_video_cost(
            v_shot.duration,
            CASE v_shot.aspect_ratio
                WHEN 'portrait' THEN 'portrait'
                WHEN 'square' THEN 'square'
                ELSE 'landscape'
            END,
            'large'
        );
        v_total_cost := v_total_cost + v_cost;
    END LOOP;

    -- 获取用户积分余额（使用正确的表名 credit_accounts）
    SELECT balance, reserved INTO v_user_balance, v_reserved
    FROM public.credit_accounts
    WHERE user_id = v_project.user_id;

    IF v_user_balance IS NULL THEN
        v_user_balance := 0;
        v_reserved := 0;
    END IF;

    -- 计算可用余额
    v_available := v_user_balance - v_reserved;

    -- 积分不足，立即停止
    IF v_available < v_total_cost THEN
        RETURN json_build_object(
            'success', false,
            'error', 'INSUFFICIENT_CREDITS',
            'message', '积分不足，请充值后再试',
            'required_credits', v_total_cost,
            'current_balance', v_user_balance,
            'available_balance', v_available,
            'reserved', v_reserved,
            'shortage', v_total_cost - v_available
        );
    END IF;

    -- ============================================================
    -- 步骤 5: 为每个分镜创建 video_tasks
    -- ============================================================
    FOR v_shot IN SELECT * FROM jsonb_to_recordset(v_shots_to_generate) AS x(
        id UUID,
        shot_index INT,
        prompt TEXT,
        duration INT,
        aspect_ratio TEXT,
        character_id UUID,
        ref_image_path TEXT
    )
    LOOP
        BEGIN
            -- 检查并发限制（再次检查，防止循环中超出）
            SELECT COUNT(*) INTO v_running_count
            FROM public.project_shots
            WHERE project_id = p_project_id
              AND status = 'running';

            IF v_running_count >= 2 THEN
                -- 设置停止原因
                v_stopped_reason := '已达到并发上限（2 个），剩余分镜未生成';
                EXIT;
            END IF;

            -- 使用 project_shot.id 作为 idempotency_key（幂等性）
            v_idempotency_key := 'project_shot_' || v_shot.id::TEXT;

            -- 构建 ref_image_urls 数组
            IF v_shot.ref_image_path IS NOT NULL THEN
                v_ref_image_urls := ARRAY[v_shot.ref_image_path];
            ELSE
                v_ref_image_urls := '{}'::TEXT[];
            END IF;

            -- 调用 create_video_task RPC（创建视频任务）
            PERFORM public.create_video_task(
                v_idempotency_key,
                v_shot.prompt,
                v_shot.character_id,
                v_ref_image_urls,
                v_shot.duration,
                CASE v_shot.aspect_ratio
                    WHEN 'portrait' THEN 'portrait'
                    WHEN 'square' THEN 'square'
                    ELSE 'landscape'
                END,
                'large'
            );

            -- 获取创建的 task_id（通过 idempotency_key 查询）
            SELECT id INTO v_task_id
            FROM public.video_tasks
            WHERE idempotency_key = v_idempotency_key;

            IF v_task_id IS NOT NULL THEN
                -- 更新 project_shots 状态和关联
                UPDATE public.project_shots
                SET status = 'running',
                    last_task_id = v_task_id,
                    updated_at = v_now
                WHERE id = v_shot.id;

                v_generated_count := v_generated_count + 1;
            ELSE
                -- 任务创建失败
                v_skipped_count := v_skipped_count + 1;
            END IF;

        EXCEPTION WHEN OTHERS THEN
            -- 单个分镜失败，继续处理下一个
            v_skipped_count := v_skipped_count + 1;
            CONTINUE;
        END;
    END LOOP;

    -- ============================================================
    -- 步骤 6: 返回结果
    -- ============================================================
    RETURN json_build_object(
        'success', true,
        'data', json_build_object(
            'project_id', p_project_id,
            'generated_count', v_generated_count,
            'skipped_count', v_skipped_count,
            'stopped_reason', v_stopped_reason,
            'message', CASE
                WHEN v_stopped_reason IS NOT NULL THEN
                    '部分完成：' || v_stopped_reason
                WHEN v_generated_count > 0 THEN
                    '成功提交 ' || v_generated_count || ' 个分镜生成任务'
                ELSE
                    '没有分镜被生成'
            END
        )
    );
END;
$$;

-- 授权 authenticated 用户调用
REVOKE EXECUTE ON FUNCTION public.generate_project_shots_batch FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_project_shots_batch TO authenticated;

-- 添加注释
COMMENT ON FUNCTION public.generate_project_shots_batch IS '
P2-4 批量生成分镜（并发控制 + 积分检查）

功能：
1. 批量生成项目分镜视频
2. 并发限制：最多 2 个分镜同时 running
3. 积分检查：生成前检查积分是否足够，不足则立即停止
4. 幂等性：使用 project_shot.id 作为 idempotency_key
5. ref_image_path 复用：直接使用已上传的图片路径

验收标准：
- 并发上限：最多 2 个 running，超出则返回 MAX_CONCURRENCY
- 积分不足：返回 INSUFFICIENT_CREDITS，不生成任何分镜
- 幂等性：重复调用不会重复扣费或创建任务
- ref_image_path：直接复用，不重复上传

安全措施：
1. FOR UPDATE 项目行锁
2. 并发数量检查（两次检查：循环前 + 循环中）
3. 积分余额验证（计算总成本 vs 用户余额）
4. 创建失败不影响其他分镜继续处理
';

-- ============================================================
-- Migration 14 完成
-- ============================================================
