-- ============================================================
-- Migration 27: 添加 Draft 状态支持（批量导入分镜功能）
-- ============================================================

-- 更新 project_shots 表的状态检查约束，添加 'draft' 状态
DROP TRIGGER IF EXISTS trigger_update_project_stats ON public.project_shots;

-- 重新创建触发器函数（处理 draft 状态）
CREATE OR REPLACE FUNCTION update_project_stats()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        -- 只有非 draft 状态才计入 total_shots
        IF NEW.status != 'draft' THEN
            UPDATE public.projects
            SET total_shots = total_shots + 1
            WHERE id = NEW.project_id;
        END IF;
    ELSIF TG_OP = 'UPDATE' THEN
        -- 从 draft 转为其他状态：total +1
        IF OLD.status = 'draft' AND NEW.status != 'draft' THEN
            UPDATE public.projects
            SET total_shots = total_shots + 1
            WHERE id = NEW.project_id;
        -- 从其他状态转为 draft：total -1
        ELSIF OLD.status != 'draft' AND NEW.status = 'draft' THEN
            UPDATE public.projects
            SET total_shots = total_shots - 1
            WHERE id = NEW.project_id;
        END IF;

        -- 更新 completed/failed 计数（只统计非 draft 的）
        IF OLD.status IS DISTINCT FROM NEW.status THEN
            UPDATE public.projects
            SET
                completed_shots = (
                    SELECT COUNT(*)
                    FROM public.project_shots
                    WHERE project_id = NEW.project_id
                    AND status = 'succeeded'
                ),
                failed_shots = (
                    SELECT COUNT(*)
                    FROM public.project_shots
                    WHERE project_id = NEW.project_id
                    AND status = 'failed'
                )
            WHERE id = NEW.project_id;
        END IF;
    ELSIF TG_OP = 'DELETE' THEN
        -- 删除分镜：如果是非 draft 状态，total -1
        IF OLD.status != 'draft' THEN
            UPDATE public.projects
            SET total_shots = total_shots - 1
            WHERE id = OLD.project_id;
        END IF;

        -- 重新计算统计
        UPDATE public.projects
        SET
            completed_shots = (
                SELECT COUNT(*)
                FROM public.project_shots
                WHERE project_id = OLD.project_id
                AND status = 'succeeded'
            ),
            failed_shots = (
                SELECT COUNT(*)
                FROM public.project_shots
                WHERE project_id = OLD.project_id
                AND status = 'failed'
            )
        WHERE id = OLD.project_id;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_project_stats
    AFTER INSERT OR UPDATE OR DELETE ON public.project_shots
    FOR EACH ROW EXECUTE FUNCTION update_project_stats();

-- ============================================================
-- Migration 27 完成
-- ============================================================
