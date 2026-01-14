# AutoVideo AI - AI 视频生成系统

基于 Next.js 16 + Supabase + Yunwu AI 的 AI 漫剧创作平台。

## 技术栈

- **前端**: Next.js 16 (App Router) + React 19 + TypeScript
- **UI**: Tailwind CSS 4
- **后端**: Supabase (PostgreSQL + Auth + RLS)
- **AI**: Yunwu AI API

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

复制环境变量示例文件：

```bash
cp .env.example .env
```

编辑 `.env` 文件，填入你的 Supabase 配置：

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
YUNWU_API_TOKEN=your-yunwu-api-token
```

**获取 Supabase 配置：**
1. 访问 [https://supabase.com](https://supabase.com) 创建新项目
2. 进入 Project Settings → API
3. 复制 Project URL 和 anon/public key
4. 复制 service_role key（仅用于服务端操作）

### 3. 执行数据库迁移

在 Supabase Dashboard 中执行以下迁移：

1. 进入 SQL Editor
2. 依次执行 `supabase/migrations/` 目录下的 SQL 文件：
   - `001_initial_schema.sql`
   - `002_rls_policies.sql`
   - `003_user_initialization.sql`
   - `004_rpc_functions.sql`
   - `005_character_video_rpc.sql`
   - `006_projects_schema.sql`
   - `007_projects_rls.sql`

### 4. 启动开发服务器

```bash
npm run dev
```

访问 [http://localhost:3000](http://localhost:3000)

## 测试命令

### 启动服务器（跨平台）

**macOS/Linux:**
```bash
npm run dev
```

**Windows (PowerShell):**
```powershell
npm run dev
```

**Windows (CMD):**
```cmd
npm run dev
```

### 测试路由（需要服务器已启动）

**测试未登录访问控制台（应重定向到登录页）：**
```bash
# macOS/Linux
curl -I http://localhost:3000/app/videos

# Windows PowerShell
Invoke-WebRequest -Uri http://localhost:3000/app/videos -Method Head
```

预期结果：HTTP 302 重定向到 `/login`

**测试未配置环境变量（应显示友好提示页面）：**
```bash
# 删除或重命名 .env 文件后测试
curl http://localhost:3000/not-configured
```

预期结果：显示"应用未配置"页面，包含配置步骤说明

## 环境变量说明

| 变量名 | 必需 | 说明 |
|--------|------|------|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase 项目 URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | Supabase 公开密钥（anon key） |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Supabase 服务端密钥（service_role key） |
| `YUNWU_API_TOKEN` | ✅ | 云雾 AI API Token |

## 项目结构

```
autovideo-ai/
├── src/
│   ├── app/                    # Next.js App Router 页面
│   │   ├── page.tsx            # 首页
│   │   ├── login/              # 登录页
│   │   ├── not-configured/     # 未配置提示页
│   │   └── layout.tsx          # 根布局
│   ├── lib/                    # 工具函数
│   │   ├── supabase/
│   │   │   ├── client.ts       # Supabase 客户端
│   │   │   └── types.ts        # TypeScript 类型定义
│   │   ├── yunwu/
│   │   │   └── api.ts          # 云雾 API 客户端
│   │   ├── config.ts           # 环境配置检测
│   │   └── utils.ts            # 通用工具函数
│   └── middleware.ts           # Next.js 中间件（认证保护）
├── supabase/
│   └── migrations/             # 数据库迁移文件
├── .env.example                # 环境变量示例
└── package.json
```

## 数据库设计

### 核心表

- `credit_accounts` - 积分账户
- `credit_transactions` - 积分流水（支持幂等）
- `characters` - 角色信息
- `video_tasks` - 视频任务
- `projects` - 项目
- `project_shots` - 项目分镜

### 积分系统（三段式）

1. **reserve** - 预留积分（冻结）
2. **capture** - 扣减积分（消费）
3. **release** - 释放积分（取消任务）

所有操作支持幂等性（通过 idempotency_key）。

## 开发规范

- 使用 TypeScript 严格模式
- 遵循飞书设计系统 UI 规范
- 所有数据库操作使用 Supabase Client
- 财务操作必须使用三阶段积分系统
- 所有 AI API 调用仅在服务端执行

## License

MIT
