# Supabase 生产环境配置检查清单

> **适用场景**：新项目部署 / 现有项目健康检查 / 内测上线前验证
>
> **检查频率**：首次部署时全量检查，后续每次部署前验证增量部分

---

## 一、数据库迁移验证

### 1.1 迁移文件完整性检查

生产环境必须已执行以下 **14 个迁移文件**（按顺序）：

| 迁移 ID | 文件名 | 功能描述 | 验证方法 |
|---------|--------|----------|----------|
| 001 | `001_initial_schema.sql` | 核心表结构（积分、角色、视频） | `SELECT * FROM public.video_tasks LIMIT 1` |
| 002 | `002_rls_policies.sql` | P0-1 基础 RLS 策略 | `SELECT * FROM pg_policies WHERE tablename = 'credit_accounts'` |
| 003 | `003_user_initialization.sql` | 用户积分初始化触发器 | `SELECT * FROM public.user_credits LIMIT 1` |
| 004 | `004_rpc_functions.sql` | P0-2 积分交易 RPC | `SELECT * FROM public.credit_transactions LIMIT 1` |
| 005 | `005_character_video_rpc.sql` | 角色创建 RPC | `SELECT * FROM public.characters LIMIT 1` |
| 006 | `006_projects_schema.sql` | P2-1 项目/分镜表结构 | `SELECT * FROM public.projects LIMIT 1` |
| 007 | `007_projects_rls.sql` | P2-1 项目基础 RLS | `SELECT * FROM public.project_shots LIMIT 1` |
| 008 | `008_add_submitting_status.sql` | P0-3 submitting 状态 | 检查 `video_tasks.status` 包含 'submitting' |
| 009 | `009_add_financial_tracking_and_dedup.sql` | P0-3 财务字段 + 去重 | 检查 `video_tasks.charged_at/released_at` 存在 |
| 010 | `010_rpc_lock_and_submit_yunwu.sql` | P0-3 FOR UPDATE 行锁 RPC | 执行 `test_lock_row()` RPC 验证 |
| 011 | `011_rpc_process_video_task_completion.sql` | P0-3 完成处理 RPC | `SELECT * FROM public.completion_logs LIMIT 1` |
| 012 | `012_add_logging_and_counters.sql` | P0-3 日志表 + 统计计数器 | `SELECT * FROM public.video_task_logs LIMIT 1` |
| 013 | `013_fix_projects_rls.sql` | **P2-1 安保修复**（关键） | 验证终态保护 RLS（见下文） |
| 014 | `014_p2_4_batch_generate_shots.sql` | P2-4 批量生成 RPC | 执行 `generate_project_shots_batch()` 测试 |

**验证命令**（Supabase Dashboard → SQL Editor）：

```sql
-- 检查所有表是否已创建
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN (
    'credit_accounts',
    'credit_transactions',
    'characters',
    'video_tasks',
    'pricing_rules',
    'projects',
    'project_shots',
    'user_credits',
    'completion_logs',
    'video_task_logs'
  )
ORDER BY table_name;

-- 预期结果：10 行，无缺失
```

---

## 二、RLS 策略安全验证

### 2.1 终态保护验证（013 迁移关键安全点）

**目标**：确保用户无法直接更新 `video_tasks` 或 `project_shots` 的终态字段（`succeeded`/`failed`）

**验证步骤**：

#### Step 1: 查看 video_tasks RLS 策略

```sql
-- 预期：应只有 "Users can update own video tasks input fields" 策略
-- 不应存在 "Users can update own video tasks" 全量策略
SELECT
    schemaname,
    tablename,
    policyname,
    permissive,
    roles,
    cmd,
    qual,
    with_check
FROM pg_policies
WHERE tablename = 'video_tasks'
  AND cmd = 'UPDATE';
```

**验收标准**：
- ✅ 存在 `Users can update own video tasks input fields` 策略
- ❌ **不存在** `Users can update own video tasks` 策略（已被 013 迁移删除）

#### Step 2: 查看 project_shots RLS 策略

```sql
SELECT
    policyname,
    cmd,
    with_check
FROM pg_policies
WHERE tablename = 'project_shots'
  AND cmd = 'UPDATE';
```

**验收标准**：
- ✅ 存在 `Users can update own project shots input fields` 策略
- ❌ **不存在** `Users can update own project shots` 全量策略

#### Step 3: 负例测试（用户尝试更新终态）

**测试 1：尝试将 `running` 更新为 `succeeded`**

```sql
-- 以普通用户身份执行（非 service_role）
UPDATE public.video_tasks
SET status = 'succeeded',
    result_video_url = 'https://malicious.example.com/fake.mp4'
WHERE id = '<test_task_id>';  -- 替换为真实 task_id
```

**预期结果**：`ERROR: new row violates row-level security policy`

**测试 2：尝试更新 `project_shots.result_video_url`**

```sql
UPDATE public.project_shots
SET status = 'succeeded',
    result_video_url = 'https://malicious.example.com/fake.mp4'
WHERE id = '<test_shot_id>';  -- 替换为真实 shot_id
```

**预期结果**：`ERROR: new row violates row-level security policy`

---

### 2.2 跨用户隔离验证

```sql
-- 测试：用户 A 无法访问用户 B 的数据
-- 1. 以用户 A 身份登录
-- 2. 执行：SELECT * FROM public.video_tasks;
-- 3. 验证：只返回用户 A 自己的任务，不应包含用户 B 的任务
```

**验证 SQL**（以 service_role 执行）：

```sql
-- 检查每个用户的 video_tasks 是否只能被自己访问
SELECT
    user_id,
    COUNT(*) as task_count,
    COUNT(DISTINCT user_id) OVER () as user_count
FROM public.video_tasks
GROUP BY user_id;

-- 验证：每个 user_id 的记录只能被对应 auth.uid() 访问
```

---

## 三、Storage Bucket 配置验证

### 3.1 ref-images Bucket 检查

**必需 Bucket**：`ref-images`（项目分镜参考图存储）

**验证步骤**：

```sql
-- 在 Supabase Dashboard → Storage → 检查以下内容：
-- 1. Bucket 名称：ref-images
-- 2. Public 访问：已启用（Public bucket）
-- 3. 文件大小限制：建议 10MB
-- 4. 允许的 MIME 类型：image/jpeg, image/png, image/gif, image/webp
```

**验证 RLS 策略**：

```sql
-- 验证 Storage RLS 是否正确配置
SELECT * FROM storage.folderes;
-- 预期：存在 ref-images 文件夹记录
```

**手动测试上传**（Supabase Dashboard → Storage → ref-images）：

1. 点击 Upload → 上传测试图片 `test.jpg`
2. 获取公共 URL：`https://<project-id>.supabase.co/storage/v1/object/public/ref-images/test.jpg`
3. 浏览器访问 URL → 验证图片可访问

---

## 四、RPC 函数完整性验证

### 4.1 核心 RPC 函数列表

| 函数名 | 功能 | 权限要求 | 验证方法 |
|--------|------|----------|----------|
| `reserve_video_credits` | 预留积分 | `SECURITY DEFINER` | `SELECT public.reserve_video_credits('test_user', 100, 'test_key');` |
| `capture_video_credits` | 扣除积分 | `SECURITY DEFINER` | 执行预留后执行 capture |
| `release_video_credits` | 释放积分 | `SECURITY DEFINER` | 执行预留后执行 release |
| `create_video_task` | 创建视频任务（P0-2） | `service_role` 仅限 | **检查 role() 检查** |
| `submit_video_task_to_yunwu` | 提交云雾（P0-3 FOR UPDATE） | `SECURITY DEFINER` | 执行并检查行锁 |
| `process_video_task_completion` | 完成处理（P0-3 三阶段） | `SECURITY DEFINER` | 验证 charged_at/released_at |
| `create_character_from_video` | 创建角色 | `SECURITY DEFINER` | 测试角色创建流程 |
| `create_project_shots_batch` | 批量创建分镜（P2-2） | `SECURITY DEFINER` | 测试批量插入 |
| `generate_project_shots_batch` | **批量生成（P2-4）** | `SECURITY DEFINER` | 测试并发控制 |

**验证命令**：

```sql
-- 检查所有 RPC 函数是否存在
SELECT
    routine_name,
    routine_type,
    security_type,
    data_type
FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN (
    'reserve_video_credits',
    'capture_video_credits',
    'release_video_credits',
    'create_video_task',
    'submit_video_task_to_yunwu',
    'process_video_task_completion',
    'create_character_from_video',
    'create_project_shots_batch',
    'generate_project_shots_batch'
  )
ORDER BY routine_name;

-- 预期结果：9 行，security_type 全部为 'DEFINER'
```

---

### 4.2 关键 RPC 验证：create_video_task service_role 检查

**P0-2 安全核心**：`create_video_task` 必须验证调用者为 `service_role`

```sql
-- 查看函数定义，确认包含 auth.role() 检查
SELECT prosrc
FROM pg_proc
WHERE proname = 'create_video_task';

-- 搜索以下内容：
-- 1. IF auth.role() != 'service_role' THEN
-- 2. RAISE EXCEPTION 'Unauthorized'
```

**验收标准**：
- ✅ 函数体包含 `auth.role() != 'service_role'` 检查
- ✅ 未授权时抛出 `EXCEPTION` 或返回错误
- ❌ 不存在 `authenticated` 用户可调用路径

---

### 4.3 P2-4 并发控制 RPC 验证

**验证 `generate_project_shots_batch` 并发限制**：

```sql
-- 测试步骤：
-- 1. 创建测试项目，包含 5 个分镜
-- 2. 手动将 2 个分镜状态改为 'running'
-- 3. 调用 generate_project_shots_batch 生成剩余 3 个
-- 4. 预期结果：返回 MAX_CONCURRENCY 错误

SELECT public.generate_project_shots_batch(
    '<project_id>'::UUID,
    ARRAY['<shot_id_1>', '<shot_id_2>', '<shot_id_3>']::UUID[],
    '<user_id>'::UUID
);
```

**预期返回**：

```json
{
  "success": false,
  "error": "MAX_CONCURRENCY",
  "message": "已有 2 个分镜正在生成中，请等待完成"
}
```

---

## 五、环境变量配置清单

### 5.1 必需环境变量（生产环境）

| 变量名 | 用途 | 获取位置 | 验证方法 |
|--------|------|----------|----------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 项目 URL | Dashboard → Settings → API | 访问 URL 返回 200 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 客户端匿名密钥 | Dashboard → Settings → API | 用于前端初始化 |
| `SUPABASE_SERVICE_ROLE_KEY` | **服务端管理员密钥** | Dashboard → Settings → API | 仅服务端使用，**绝不可暴露** |
| `YUNWU_API_TOKEN` | 云雾 API Token | 云雾控制台 | 测试 API 调用 |
| `YUNWU_WEBHOOK_TOKEN` | Webhook 验证密钥 | 自定义（可与 API_TOKEN 同） | 测试 Webhook 签名 |
| `NEXT_PUBLIC_APP_URL` | 应用公开 URL | 部署域名 | 用于邮件链接/回调 |

---

### 5.2 安全检查清单

#### ✅ 安全最佳实践

1. **密钥分离**：
   - `SUPABASE_SERVICE_ROLE_KEY` 仅在服务端使用
   - 前端代码绝不包含 `service_role` 相关调用
   - `.env.local` 文件已加入 `.gitignore`

2. **Webhook Token**：
   - `YUNWU_WEBHOOK_TOKEN` 与 `YUNWU_API_TOKEN` 可独立配置
   - Webhook 端点验证 Token 签名

3. **生产环境专用**：
   - 生产与开发环境使用不同的 Supabase 项目
   - 生产环境 `YUNWU_API_TOKEN` 独立管理

#### ❌ 常见安全风险

| 风险 | 检测方法 | 修复方法 |
|------|----------|----------|
| `service_role` 泄露到前端 | 搜索前端代码包含 `SERVICE_ROLE_KEY` | 移除或使用 `anon_key` |
| `.env` 文件提交到 Git | 检查 `git log` | 立即轮换密钥 |
| 云雾 Token 可逆存储 | 检查数据库明文字段 | 使用加密存储或环境变量 |

---

## 六、生产环境健康检查（部署后验证）

### 6.1 数据库连接测试

```sql
-- 测试数据库连接与权限
SELECT
    current_user,
    current_database(),
    inet_server_addr(),
    inet_server_port(),
    version();
```

**预期结果**：返回当前数据库信息，无错误

---

### 6.2 RLS 策略激活验证

```sql
-- 验证所有敏感表已启用 RLS
SELECT
    tablename,
    rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'credit_accounts',
    'credit_transactions',
    'characters',
    'video_tasks',
    'projects',
    'project_shots'
  )
ORDER BY tablename;

-- 预期结果：rowsecurity 全部为 true
```

---

### 6.3 RPC 函数权限验证

```sql
-- 验证 authenticated 用户可调用的 RPC
SELECT
    routine_name,
    security_type
FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN (
    'create_character_from_video',
    'create_project_shots_batch',
    'generate_project_shots_batch'
  );

-- 预期结果：security_type = 'DEFINER'
```

---

### 6.4 积分系统完整性检查

```sql
-- 检查用户积分初始化触发器
SELECT
    trigger_name,
    event_manipulation,
    event_object_table
FROM information_schema.triggers
WHERE trigger_name = 'on_auth_user_create_init_credits';

-- 预期结果：触发器存在，关联 auth.users
```

---

### 6.5 定价规则初始化

```sql
-- 检查定价规则是否存在
SELECT
    size,
    aspect_ratio,
    cost_per_second,
    is_active
FROM public.pricing_rules
WHERE is_active = true
ORDER BY size, aspect_ratio;

-- 预期结果：至少 6 条记录（3 size × 2 ratio）
-- 示例：
-- large × landscape = 20 积分/秒
-- large × portrait = 25 积分/秒
-- small × landscape = 10 积分/秒
-- small × portrait = 12 积分/秒
-- ...
```

**如无数据，执行初始化**（参考 `004_rpc_functions.sql` 中 `initialize_pricing_rules`）

---

## 七、验收标准总结

### ✅ 部署可验收条件

所有以下条件满足时，生产环境配置通过验收：

1. **数据库**：
   - [ ] 14 个迁移文件全部执行成功
   - [ ] 所有表存在且 RLS 已启用
   - [ ] 定价规则已初始化（至少 6 条）

2. **安全性**：
   - [ ] 终态保护 RLS 生效（用户无法更新 succeeded/failed）
   - [ ] `create_video_task` 包含 `service_role` 检查
   - [ ] 跨用户数据隔离验证通过

3. **RPC 函数**：
   - [ ] 9 个核心 RPC 存在且 `security_type = 'DEFINER'`
   - [ ] `generate_project_shots_batch` 并发限制测试通过

4. **Storage**：
   - [ ] `ref-images` bucket 已创建且 Public 访问已启用
   - [ ] 上传测试图片成功并可通过公共 URL 访问

5. **环境变量**：
   - [ ] 所有 6 个必需变量已配置
   - [ ] `service_role` 仅在服务端使用，未泄露到前端

---

### ❌ 部署阻塞问题

如出现以下任一问题，**必须修复**后才能上线：

- ❌ 任一迁移文件未执行或执行失败
- ❌ RLS 策略未启用或存在 `Users can update own xxx` 全量策略
- ❌ `create_video_task` 可被 `authenticated` 用户调用
- ❌ `ref-images` bucket 不存在或无法公开访问
- ❌ `service_role` 出现在前端代码中

---

## 八、附录：快速验证脚本

**复制以下 SQL 到 Supabase Dashboard → SQL Editor 一键执行**：

```sql
-- ============================================================
-- 生产环境一键健康检查脚本
-- ============================================================

DO $$
DECLARE
    v_migration_count INT;
    v_rls_enabled INT;
    v_rpc_count INT;
    v_bucket_count INT;
    v_pricing_rules_count INT;
BEGIN
    -- 1. 检查迁移表数量（预期 10 个核心表）
    SELECT COUNT(DISTINCT table_name)
    INTO v_migration_count
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN (
        'credit_accounts',
        'credit_transactions',
        'characters',
        'video_tasks',
        'pricing_rules',
        'projects',
        'project_shots',
        'user_credits',
        'completion_logs',
        'video_task_logs'
      );

    -- 2. 检查 RLS 启用状态
    SELECT COUNT(*)
    INTO v_rls_enabled
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename IN (
        'credit_accounts',
        'credit_transactions',
        'characters',
        'video_tasks',
        'projects',
        'project_shots'
      )
      AND rowsecurity = true;

    -- 3. 检查 RPC 函数数量
    SELECT COUNT(*)
    INTO v_rpc_count
    FROM information_schema.routines
    WHERE routine_schema = 'public'
      AND routine_name IN (
        'reserve_video_credits',
        'capture_video_credits',
        'release_video_credits',
        'create_video_task',
        'submit_video_task_to_yunwu',
        'process_video_task_completion',
        'create_character_from_video',
        'create_project_shots_batch',
        'generate_project_shots_batch'
      )
      AND security_type = 'DEFINER';

    -- 4. 检查定价规则
    SELECT COUNT(*)
    INTO v_pricing_rules_count
    FROM public.pricing_rules
    WHERE is_active = true;

    -- 输出结果
    RAISE NOTICE '==================================================';
    RAISE NOTICE '生产环境健康检查结果';
    RAISE NOTICE '==================================================';
    RAISE NOTICE '✅ 核心表数量: % (预期: 10)', v_migration_count;
    RAISE NOTICE '✅ RLS 启用表数: % (预期: 6)', v_rls_enabled;
    RAISE NOTICE '✅ RPC 函数数量: % (预期: 9)', v_rpc_count;
    RAISE NOTICE '✅ 定价规则数量: % (预期: ≥6)', v_pricing_rules_count;
    RAISE NOTICE '==================================================';

    -- 判定验收结果
    IF v_migration_count = 10
       AND v_rls_enabled = 6
       AND v_rpc_count = 9
       AND v_pricing_rules_count >= 6
    THEN
        RAISE NOTICE '🎉 验收通过！生产环境配置完整。';
    ELSE
        RAISE NOTICE '⚠️  验收未通过，请检查上述项目。';
    END IF;
END $$;
```

**预期输出**：

```
==================================================
生产环境健康检查结果
==================================================
✅ 核心表数量: 10 (预期: 10)
✅ RLS 启用表数: 6 (预期: 6)
✅ RPC 函数数量: 9 (预期: 9)
✅ 定价规则数量: 6 (预期: ≥6)
==================================================
🎉 验收通过！生产环境配置完整。
```

---

**文档版本**：v1.0
**最后更新**：2025-01-07
**维护者**：AutoVideo AI Team
