-- ============================================================
-- Migration 6: 项目与分镜表（Excel 批量生成核心）
-- ============================================================

-- 1. 项目表
CREATE TABLE public.projects (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,

    -- 统计信息
    total_shots INT DEFAULT 0,
    completed_shots INT DEFAULT 0,
    failed_shots INT DEFAULT 0,

    -- 成本信息
    total_cost_credits INT DEFAULT 0,

    -- 导入信息
    import_source TEXT, -- 'excel' | 'manual'
    import_metadata JSONB DEFAULT '{}',

    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_projects_user_id ON public.projects (user_id);
CREATE INDEX idx_projects_created_at ON public.projects (created_at DESC);

-- 2. 项目分镜表
CREATE TABLE public.project_shots (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_id UUID REFERENCES public.projects ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,

    -- 分镜序号
    shot_index INT NOT NULL,

    -- 角色关联
    character_id UUID REFERENCES public.characters(id) ON DELETE SET NULL,
    character_name TEXT, -- 冗余字段，用于导入

    -- 用户输入
    prompt TEXT NOT NULL,
    duration INT DEFAULT 10,
    aspect_ratio TEXT DEFAULT '16:9' CHECK (aspect_ratio IN ('16:9', '9:16', '1:1')),
    ref_image_path TEXT, -- Storage 路径

    -- 生成任务关联
    last_task_id UUID REFERENCES public.video_tasks(id) ON DELETE SET NULL,

    -- 状态
    status TEXT DEFAULT 'pending' CHECK (status IN (
        'pending', 'queued', 'running', 'succeeded', 'failed', 'canceled'
    )),

    -- 结果
    result_video_url TEXT,
    error_message TEXT,

    -- 成本
    cost_credits INT DEFAULT 0,

    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_project_shots_project_id ON public.project_shots (project_id);
CREATE INDEX idx_project_shots_user_id ON public.project_shots (user_id);
CREATE INDEX idx_project_shots_status ON public.project_shots (status);

-- 确保同一项目内 shot_index 唯一
CREATE UNIQUE INDEX idx_project_shots_index
    ON public.project_shots (project_id, shot_index);

-- 3. 更新时间触发器
CREATE TRIGGER update_projects_updated_at
    BEFORE UPDATE ON public.projects
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_project_shots_updated_at
    BEFORE UPDATE ON public.project_shots
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 4. 更新项目统计的触发器
CREATE OR REPLACE FUNCTION update_project_stats()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        -- 新增分镜：total +1
        UPDATE public.projects
        SET total_shots = total_shots + 1
        WHERE id = NEW.project_id;
    ELSIF TG_OP = 'UPDATE' THEN
        -- 更新分镜状态：更新 completed/failed 计数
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
        -- 删除分镜：total -1，重新计算统计
        UPDATE public.projects
        SET
            total_shots = total_shots - 1,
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
-- Migration 6 完成
-- ============================================================
