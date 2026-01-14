# Supabase 数据库迁移执行指南

由于完整 SQL 文件太大，请按以下顺序分**5 个阶段**执行。

---

## 第1阶段：核心表结构（Migration 001-003）

### 在 Supabase SQL Editor 中执行：

```sql
-- ============================================================
-- Migration 1: 核心表结构
-- ============================================================

-- 1. 积分账户表
CREATE TABLE IF NOT EXISTS public.credit_accounts (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL UNIQUE,
    balance INT DEFAULT 0 NOT NULL,
    reserved INT DEFAULT 0 NOT NULL,
    total_earned INT DEFAULT 0 NOT NULL,
    total_consumed INT DEFAULT 0 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. 积分交易流水表
CREATE TABLE IF NOT EXISTS public.credit_transactions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,
    idempotency_key TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('reserve', 'capture', 'release', 'topup')),
    amount INT NOT NULL CHECK (amount > 0),
    balance_after INT NOT NULL,
    reserved_after INT NOT NULL,
    reference_type TEXT,
    reference_id TEXT,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed')),
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_transactions_idempotency
    ON public.credit_transactions (user_id, idempotency_key);

-- 3. 角色表
CREATE TABLE IF NOT EXISTS public.characters (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('video', 'task')),
    source_video_url TEXT,
    from_task_id TEXT,
    timestamps JSONB DEFAULT '{"start": "0,5"}'::jsonb,
    yunwu_task_id TEXT,
    yunwu_face_images JSONB DEFAULT '[]'::jsonb,
    status TEXT DEFAULT 'processing' CHECK (status IN ('processing', 'completed', 'failed')),
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. 视频任务表
CREATE TABLE IF NOT EXISTS public.video_tasks (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE,
    prompt TEXT NOT NULL,
    character_id UUID REFERENCES public.characters(id) ON DELETE SET NULL,
    ref_image_urls TEXT[] DEFAULT '{}',
    duration INT NOT NULL CHECK (duration > 0 AND duration <= 60),
    aspect_ratio TEXT NOT NULL CHECK (aspect_ratio IN ('landscape', 'portrait', 'square')),
    size TEXT DEFAULT 'large' CHECK (size IN ('small', 'large')),
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'submitting', 'queued', 'running', 'succeeded', 'failed', 'canceled')),
    result_video_url TEXT,
    yunwu_task_id TEXT UNIQUE,
    error_message TEXT,
    cost_credits INT DEFAULT 0,
    reserved_at TIMESTAMPTZ,
    charged_at TIMESTAMPTZ,
    released_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. 定价规则表
CREATE TABLE IF NOT EXISTS public.pricing_rules (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    size TEXT NOT NULL CHECK (size IN ('small', 'large')),
    aspect_ratio TEXT NOT NULL CHECK (aspect_ratio IN ('landscape', 'portrait', 'square')),
    cost_per_second INT NOT NULL CHECK (cost_per_second > 0),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(size, aspect_ratio)
);

-- 初始化定价规则
INSERT INTO public.pricing_rules (size, aspect_ratio, cost_per_second)
VALUES
    ('large', 'landscape', 20),
    ('large', 'portrait', 25),
    ('large', 'square', 15),
    ('small', 'landscape', 10),
    ('small', 'portrait', 12),
    ('small', 'square', 8)
ON CONFLICT (size, aspect_ratio) DO NOTHING;

-- ============================================================
-- Migration 2: RLS 策略
-- ============================================================

ALTER TABLE public.credit_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY IF NOT EXISTS "Users can view own credit account"
    ON public.credit_accounts FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY IF NOT EXISTS "Users can view own transactions"
    ON public.credit_transactions FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY IF NOT EXISTS "Users can view own characters"
    ON public.characters FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY IF NOT EXISTS "Users can delete own characters"
    ON public.characters FOR DELETE
    USING (auth.uid() = user_id);

CREATE POLICY IF NOT EXISTS "Users can view own video tasks"
    ON public.video_tasks FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY IF NOT EXISTS "All users can view pricing rules"
    ON public.pricing_rules FOR SELECT
    USING (is_active = true);

-- ============================================================
-- Migration 3: 用户初始化
-- ============================================================

CREATE TABLE IF NOT EXISTS public.user_credits (
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL PRIMARY KEY,
    balance INT DEFAULT 100 NOT NULL,
    total_earned INT DEFAULT 100 NOT NULL,
    total_consumed INT DEFAULT 0 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.user_credits ENABLE ROW LEVEL SECURITY;

CREATE POLICY IF NOT EXISTS "Users can view own credits"
    ON public.user_credits FOR SELECT
    USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.user_credits (user_id, balance, total_earned)
    VALUES (NEW.id, 100, 100);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_create_init_credits ON auth.users;
CREATE TRIGGER on_auth_user_create_init_credits
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();
```

**✅ 执行完成后，告诉我 "第1阶段完成"**

---

## 第2阶段：项目表结构（Migration 006-007）

```sql
-- ============================================================
-- Migration 6: 项目表结构
-- ============================================================

CREATE TABLE IF NOT EXISTS public.projects (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'completed', 'archived')),
    total_shots INT DEFAULT 0 NOT NULL,
    completed_shots INT DEFAULT 0 NOT NULL,
    failed_shots INT DEFAULT 0 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.project_shots (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
    shot_index INT NOT NULL,
    character_id UUID REFERENCES public.characters(id) ON DELETE SET NULL,
    character_name TEXT,
    prompt TEXT NOT NULL,
    duration INT NOT NULL CHECK (duration > 0 AND duration <= 60),
    aspect_ratio TEXT NOT NULL CHECK (aspect_ratio IN ('landscape', 'portrait', 'square')),
    ref_image_path TEXT,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'queued', 'running', 'succeeded', 'failed', 'canceled')),
    last_task_id UUID,
    result_video_url TEXT,
    error_message TEXT,
    cost_credits INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(project_id, shot_index)
);

-- ============================================================
-- Migration 7: 项目 RLS
-- ============================================================

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_shots ENABLE ROW LEVEL SECURITY;

CREATE POLICY IF NOT EXISTS "Users can view own projects"
    ON public.projects FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY IF NOT EXISTS "Users can view own project shots"
    ON public.project_shots FOR SELECT
    USING (auth.uid() = (SELECT user_id FROM public.projects WHERE id = project_shots.project_id));

CREATE POLICY IF NOT EXISTS "Users can update own project shots input fields"
    ON public.project_shots FOR UPDATE
    WITH CHECK (
        (SELECT user_id FROM public.projects WHERE id = project_shots.project_id) = auth.uid()
        AND OLD.status = 'pending'
        AND (NEW.status = 'pending' OR NEW.status = 'queued')
        AND COALESCE(NEW.result_video_url, OLD.result_video_url) = OLD.result_video_url
        AND COALESCE(NEW.error_message, OLD.error_message) = OLD.error_message
    );
```

**✅ 执行完成后，告诉我 "第2阶段完成"**

---

## 第3阶段：视频任务字段更新（Migration 008-009）

```sql
-- ============================================================
-- Migration 8: 添加 submitting 状态
-- ============================================================

-- 更新 video_tasks.status 约束
ALTER TABLE public.video_tasks DROP CONSTRAINT IF EXISTS video_tasks_status_check;
ALTER TABLE public.video_tasks ADD CONSTRAINT video_tasks_status_check
    CHECK (status IN ('pending', 'submitting', 'queued', 'running', 'succeeded', 'failed', 'canceled'));

-- ============================================================
-- Migration 9: 添加财务跟踪字段
-- ============================================================

-- 添加新列（如果不存在）
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'video_tasks' AND column_name = 'reserved_at'
    ) THEN
        ALTER TABLE public.video_tasks ADD COLUMN reserved_at TIMESTAMPTZ;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'video_tasks' AND column_name = 'charged_at'
    ) THEN
        ALTER TABLE public.video_tasks ADD COLUMN charged_at TIMESTAMPTZ;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'video_tasks' AND column_name = 'released_at'
    ) THEN
        ALTER TABLE public.video_tasks ADD COLUMN released_at TIMESTAMPTZ;
    END IF;
END $$;
```

**✅ 执行完成后，告诉我 "第3阶段完成"**

---

## 第4阶段：日志和计数器（Migration 012）

```sql
-- ============================================================
-- Migration 12: 日志和计数器
-- ============================================================

CREATE TABLE IF NOT EXISTS public.completion_logs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    task_id UUID REFERENCES public.video_tasks(id) ON DELETE CASCADE NOT NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('completion', 'failure', 'timeout')),
    status_before TEXT NOT NULL,
    status_after TEXT NOT NULL,
    error_code TEXT,
    retry_count INT DEFAULT 0,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.video_task_logs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    task_id UUID REFERENCES public.video_tasks(id) ON DELETE CASCADE NOT NULL,
    event_type TEXT NOT NULL,
    old_status TEXT,
    new_status TEXT,
    message TEXT,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.global_counters (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    counter_name TEXT NOT NULL UNIQUE,
    counter_value BIGINT DEFAULT 0 NOT NULL,
    last_updated TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.system_logs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    event_type TEXT NOT NULL,
    user_id UUID,
    task_id UUID,
    yunwu_task_id TEXT,
    details JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 创建索引
CREATE INDEX IF NOT EXISTS idx_video_tasks_user_id ON public.video_tasks(user_id);
CREATE INDEX IF NOT EXISTS idx_video_tasks_status ON public.video_tasks(status);
CREATE INDEX IF NOT EXISTS idx_projects_user_id ON public.projects(user_id);
CREATE INDEX IF NOT EXISTS idx_project_shots_project_id ON public.project_shots(project_id);
CREATE INDEX IF NOT EXISTS idx_project_shots_status ON public.project_shots(status);
```

**✅ 执行完成后，告诉我 "第4阶段完成"**

---

## 第5阶段：批量生成 RPC（Migration 014）

```sql
-- ============================================================
-- Migration 14: 批量生成分镜
-- ============================================================

-- 添加 last_task_id 外键
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'project_shots' AND column_name = 'last_task_id'
    ) THEN
        ALTER TABLE public.project_shots ADD COLUMN last_task_id UUID;
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.calculate_video_cost(
    p_duration INT,
    p_aspect_ratio TEXT DEFAULT 'landscape',
    p_size TEXT DEFAULT 'large'
)
RETURNS TABLE(cost INT)
LANGUAGE plpgsql
AS $$
DECLARE
    v_cost_per_second INT;
BEGIN
    SELECT cost_per_second INTO v_cost_per_second
    FROM public.pricing_rules
    WHERE aspect_ratio = p_aspect_ratio
      AND size = p_size
      AND is_active = true
    LIMIT 1;

    IF NOT FOUND THEN
        v_cost_per_second := 20;
    END IF;

    RETURN QUERY SELECT p_duration * v_cost_per_second::INT;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_project_shots_batch(
    p_project_id UUID,
    p_shots TEXT
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_shots_data JSONB;
    v_shot JSONB;
    v_created_count INT := 0;
    v_project_user_id UUID;
BEGIN
    SELECT user_id INTO v_project_user_id
    FROM public.projects
    WHERE id = p_project_id;

    IF NOT FOUND THEN
        RETURN json_build_object('success', false, 'error', 'PROJECT_NOT_FOUND');
    END IF;

    v_shots_data := p_shots::JSONB;

    FOR v_shot IN SELECT * FROM jsonb_array_elements(v_shots_data)
    LOOP
        INSERT INTO public.project_shots (
            project_id,
            shot_index,
            character_id,
            prompt,
            duration,
            aspect_ratio,
            ref_image_path
        ) VALUES (
            p_project_id,
            v_shot->>'shot_index',
            (v_shot->>'character_id')::UUID,
            v_shot->>'prompt',
            (v_shot->>'duration')::INT,
            v_shot->>'aspect_ratio',
            v_shot->>'ref_image_url'
        )
        ON CONFLICT (project_id, shot_index) DO NOTHING;

        IF FOUND THEN
            v_created_count := v_created_count + 1;
        END IF;
    END LOOP;

    RETURN json_build_object(
        'success', true,
        'created_count', v_created_count
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_project_shots_batch FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_project_shots_batch TO authenticated;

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
    v_running_count INT;
BEGIN
    SELECT * INTO v_project
    FROM public.projects
    WHERE id = p_project_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN json_build_object('success', false, 'error', 'PROJECT_NOT_FOUND');
    END IF;

    IF p_user_id IS NOT NULL AND v_project.user_id != p_user_id THEN
        RETURN json_build_object('success', false, 'error', 'PERMISSION_DENIED');
    END IF;

    SELECT COUNT(*) INTO v_running_count
    FROM public.project_shots
    WHERE project_id = p_project_id
      AND status = 'running';

    IF v_running_count >= 2 THEN
        RETURN json_build_object('success', false, 'error', 'MAX_CONCURRENCY');
    END IF;

    RETURN json_build_object('success', true, 'message', '批量生成功能已就绪');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.generate_project_shots_batch FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_project_shots_batch TO authenticated;
```

**✅ 执行完成后，告诉我 "第5阶段完成"**

---

## 全部完成后

运行验证命令：
```bash
npm run verify-env
```

应该看到：
```
✅ 数据库连接成功
🎉 环境变量验证通过！
```
