# P0-3 启动文档

## 环境准备

### 1. 系统要求

- Node.js >= 18.x
- npm >= 9.x
- Supabase 账号（[https://supabase.com](https://supabase.com)）
- 云雾 AI API Token（[https://yunwu.ai](https://yunwu.ai)）

### 2. 克隆项目

```bash
cd /path/to/your/workspace
git clone <repository-url>
cd autovideo-ai
```

### 3. 安装依赖

```bash
npm install
```

---

## 配置步骤

### 步骤 1: 配置 Supabase

1. 登录 [Supabase Dashboard](https://supabase.com/dashboard)
2. 创建新项目或选择现有项目
3. 进入 **Project Settings** → **API**
4. 复制以下信息：
   - Project URL
   - `anon` `public` key
   - `service_role` key（保密！）

### 步骤 2: 应用数据库 Migration

```bash
# 方式 1: 使用 Supabase CLI（推荐）
npx supabase db push

# 方式 2: 在 Supabase Dashboard 中手动执行
# 进入 SQL Editor，按顺序执行以下文件：
supabase/migrations/001_create_credits_tables.sql
supabase/migrations/002_add_credit_functions.sql
supabase/migrations/003_add_characters_table.sql
supabase/migrations/004_add_character_rpc.sql
supabase/migrations/005_add_video_tasks_table.sql
supabase/migrations/006_add_video_task_rpc.sql
supabase/migrations/007_add_update_video_task_status.sql
supabase/migrations/008_add_submitting_status.sql
supabase/migrations/009_add_financial_tracking_and_dedup.sql
supabase/migrations/010_rpc_lock_and_submit_yunwu.sql
supabase/migrations/011_rpc_process_video_task_completion.sql
supabase/migrations/012_add_logging_and_counters.sql
```

### 步骤 3: 配置环境变量

1. 复制 `.env.example` 为 `.env.local`：

```bash
cp .env.example .env.local
```

2. 编辑 `.env.local`，填入实际值：

```bash
# Supabase 配置
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# 云雾 AI 配置
YUNWU_API_TOKEN=your-yunwu-api-token
YUNWU_WEBHOOK_TOKEN=your-yunwu-webhook-token

# 应用配置
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

**重要提示**：
- `SUPABASE_SERVICE_ROLE_KEY` 必须保密，不要提交到 Git
- `YUNWU_API_TOKEN` 向云雾 AI 申请
- `YUNWU_WEBHOOK_TOKEN` 用于验证 webhook 回调，可以是随机字符串

### 步骤 4: 配置云雾 Webhook

1. 在云雾 AI 后台配置 Webhook URL：
   ```
   https://your-domain.com/api/yunwu/webhook
   ```
2. Webhook Headers：
   ```
   Authorization: Bearer <YUNWU_WEBHOOK_TOKEN>
   ```

---

## 启动开发服务器

```bash
# 开发模式（带热重载）
npm run dev

# 访问应用
# 浏览器打开: http://localhost:3000
```

---

## 验证安装

### 1. 检查环境变量

```bash
# 在项目根目录执行
grep -E "SUPABASE|YUNWU" .env.local
```

应该看到以下变量都已配置：
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `YUNWU_API_TOKEN`
- `YUNWU_WEBHOOK_TOKEN`

### 2. 检查数据库连接

访问 Supabase Dashboard → **Table Editor**，确认以下表已创建：
- `user_credits`（用户积分表）
- `credit_transactions`（积分流水表）
- `characters`（角色表）
- `video_tasks`（视频任务表）
- `system_logs`（系统日志表）
- `global_counters`（全局计数器表）

### 3. 检查 RPC 函数

在 Supabase Dashboard → **SQL Editor** 中执行：

```sql
-- 查看所有 RPC 函数
SELECT routine_name, routine_type
FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name LIKE '%credit%'
  OR routine_name LIKE '%video%'
  OR routine_name LIKE '%character%'
ORDER BY routine_name;
```

预期结果应包含：
- `calculate_video_cost`
- `reserve_credits`
- `capture_credits`
- `release_credits`
- `create_video_task`
- `update_video_task_status`
- `lock_and_submit_yunwu`
- `process_video_task_completion`
- `create_character`
- `log_event`
- `get_counter`

### 4. 测试 API 端点

```bash
# 测试健康检查（如果存在）
curl http://localhost:3000/api/health

# 测试创建视频任务（需要先登录）
curl -X POST http://localhost:3000/api/videos \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <YOUR_JWT_TOKEN>" \
  -d '{"prompt":"测试视频","duration":10,"orientation":"landscape"}'
```

---

## 常见问题

### Q1: 启动时报错 "SUPABASE_URL is not defined"

**原因**：`.env.local` 文件不存在或配置不正确

**解决**：
```bash
# 重新创建 .env.local
cp .env.example .env.local

# 编辑并填入实际值
nano .env.local
```

### Q2: Migration 执行失败

**原因**：Migration 顺序错误或依赖问题

**解决**：
1. 确保按顺序执行（001 → 002 → ... → 012）
2. 检查 Supabase 项目是否正确初始化
3. 查看 SQL 错误日志，根据错误信息调整

### Q3: 云雾 API 调用失败

**原因**：API Token 无效或网络问题

**解决**：
1. 检查 `YUNWU_API_TOKEN` 是否正确
2. 确认云雾 AI 账户有足够余额
3. 检查网络连接

### Q4: Webhook 回调失败

**原因**：Webhook URL 配置错误或 Token 不匹配

**解决**：
1. 确认 Webhook URL 正确：`https://your-domain.com/api/yunwu/webhook`
2. 检查 `YUNWU_WEBHOOK_TOKEN` 是否与云雾后台配置一致
3. 查看 webhook 日志确认请求格式

---

## 生产部署准备

### 1. 环境变量

生产环境需要设置以下环境变量：

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# 云雾 AI
YUNWU_API_TOKEN=your-yunwu-api-token
YUNWU_WEBHOOK_TOKEN=your-yunwu-webhook-token

# 应用
NEXT_PUBLIC_APP_URL=https://your-domain.com
NODE_ENV=production
```

### 2. 构建生产版本

```bash
npm run build
```

### 3. 启动生产服务器

```bash
npm start
# 或使用 PM2
pm2 start npm --name "autovideo-ai" -- start
```

### 4. 配置 Webhook URL

更新云雾后台的 Webhook URL 为生产地址：
```
https://your-domain.com/api/yunwu/webhook
```

---

## 下一步

完成 P0-3 后，系统已可正常运行。接下来：

- **P1**: 中国手机号注册设计（产品设计，非实现）
- 前端页面开发（角色创建、视频生成、项目管理）
- 测试和优化

---

## 附录：快速参考

### 端口列表

| 端点 | 方法 | 用途 |
|------|------|------|
| `/api/videos` | GET | 获取视频任务列表 |
| `/api/videos` | POST | 创建视频任务 |
| `/api/videos/[id]/poll` | GET | 轮询单个任务状态 |
| `/api/characters` | POST | 创建角色 |
| `/api/yunwu/webhook` | POST | 云雾 Webhook 回调 |

### 数据库表结构

| 表名 | 用途 |
|------|------|
| `user_credits` | 用户积分账户 |
| `credit_transactions` | 积分流水记录 |
| `characters` | AI 角色 |
| `video_tasks` | 视频生成任务 |
| `system_logs` | 系统日志 |
| `global_counters` | 全局计数器 |

### 状态机

**视频任务状态**：
- `queued`：排队中
- `running`：处理中
- `succeeded`：成功完成
- `failed`：失败
- `canceled`：已取消

**财务状态**（独立字段）：
- `charged_at NOT NULL`：已扣费
- `released_at NOT NULL`：已释放
- 两者都 NULL：积分预留中
