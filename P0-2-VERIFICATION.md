# P0-2 验证文档 v3.0 - 数据库级别 RPC 行锁 + 日志追踪

## 修正总结（第三版）

### ✅ 已修正的 6 个致命问题

#### 修正 1: 数据库级别行锁 RPC（lock_and_submit_yunwu）
**问题**：Supabase JS 的 `.for('update')` 不可靠，无法真正防止并发
**修正**：
- 创建 RPC `lock_and_submit_yunwu`（Migration 010）
- **FOR UPDATE 行锁在数据库内部执行**，不依赖 Supabase JS
- 检查 `yunwu_task_id` 是否存在（幂等性）
- 检查 `submit_attempts`（最多 3 次）
- 检查 `submit_started_at`（5 分钟超时自动重试）

**验收标准**：并发两个 POST 同一 idempotency_key，必须只有一个能拿到 `allow_submit=true`，另一个直接返回 `already_submitted=true`

**代码**：`supabase/migrations/010_rpc_lock_and_submit_yunwu.sql`
```sql
-- 🔒 行锁查询任务（FOR UPDATE）
SELECT * INTO v_task
FROM public.video_tasks
WHERE id = p_task_id AND user_id = p_user_id
FOR UPDATE;  -- 🔒 行级锁，防止并发

-- 幂等性检查 - 已有 yunwu_task_id，直接返回
IF v_task.yunwu_task_id IS NOT NULL THEN
  RETURN json_build_object('success', true, 'already_submitted', true, ...);
END IF;
```

---

#### 修正 2: 统一状态机 + 财务字段独立（charged_at/released_at）
**问题**：
1. 状态命名不一致（queued/running/succeeded vs pending/reserved/processing）
2. **财务状态依赖字符串猜测**，无法判断"是否已扣费/退费"

**修正**：
- 统一状态机：`queued → running → succeeded/failed/canceled`（Migration 009）
- **独立财务字段**：
  - `charged_at TIMESTAMPTZ` → 积分扣减时间（NULL = 未扣费）
  - `released_at TIMESTAMPTZ` → 积分释放时间（NULL = 未释放）
- `submit_started_at TIMESTAMPTZ` → 云雾提交开始时间
- `submit_attempts INT DEFAULT 0` → 提交重试次数

**关键点**：不依赖 `status` 字符串判断财务状态，而是用独立字段 `charged_at/released_at`

**代码**：`supabase/migrations/009_add_financial_tracking_and_dedup.sql`

---

#### 修正 3: 原子化终态推进 RPC（process_video_task_completion）
**问题**：webhook + poll 可能同时触发 capture/release，导致重复扣费
**修正**：
- 创建 RPC `process_video_task_completion`（Migration 011）
- **FOR UPDATE 行锁 + 终态推进 + 财务动作全部在单个 RPC 中**
- 检查 `charged_at/released_at` 而不是 `status` 字符串
- 幂等性：已是终态直接返回

**验收标准**：并发 webhook + poll，只能有一个执行 capture/release

**代码**：`supabase/migrations/011_rpc_process_video_task_completion.sql`
```sql
-- 🔒 行锁查询任务
SELECT * INTO v_task FROM public.video_tasks WHERE id = p_task_id FOR UPDATE;

-- 幂等性检查 - 已是财务终态
IF v_task.charged_at IS NOT NULL THEN
  RETURN json_build_object('success', true, 'already_processed', true, ...);
END IF;

-- 首次进入终态 - 扣减积分
PERFORM public.capture_credits(v_idempotency_key, v_cost_credits, ...);

-- 更新财务字段
UPDATE public.video_tasks SET charged_at = v_now WHERE id = p_task_id;
```

---

#### 修正 4: 数据库级别去重（唯一约束 + submit_attempts）
**问题**：(user_id, idempotency_key) 没有唯一约束，可能创建重复任务
**修正**：
- 添加 **UNIQUE (user_id, idempotency_key) 约束**（Migration 009）
- 添加 `submit_attempts` 字段限制提交次数（最多 3 次）
- 添加 `submit_started_at` 字段防止并发重复提交

**验收标准**：相同 user_id + idempotency_key 只能创建一个任务

**代码**：`supabase/migrations/009_add_financial_tracking_and_dedup.sql`
```sql
-- 创建唯一索引
CREATE UNIQUE INDEX video_tasks_user_idempotency_key_idx
ON public.video_tasks (user_id, idempotency_key);
```

---

#### 修正 5: 日志计数器和审计追踪（可验收证据）
**问题**：没有证据证明"云雾 API 只调用一次"
**修正**：
- 创建 `system_logs` 表（Migration 012）
- 创建 `global_counters` 表（全局计数器）
- 创建 RPC `log_event` 记录所有关键操作
- 创建视图 `yunwu_api_call_summary` 和 `credit_operation_summary`

**验收证据**（三类）：
1. **服务端日志计数**：`SELECT * FROM global_counters WHERE counter_name LIKE 'yunwu_create%';`
2. **数据库证据**：`SELECT * FROM system_logs WHERE event_type = 'yunwu_create_skipped_idempotent';`
3. **并发证据**：执行并发测试，验证 `yunwu_create_skipped_idempotent > 0`

**代码**：`supabase/migrations/012_add_logging_and_counters.sql`

---

#### 修正 6: 明确前端重试策略（文档更新）
**问题**：前端重试策略不明确，可能重复 POST
**修正**：
- **禁止自动 POST 重试**（只允许用户手动重试）
- **只允许 poll 端点自动重试**
- 更新文档明确说明重试策略

**代码**：本文档"前端重试策略"章节

---

## 完整流程图（第三版）

### POST /api/videos 创建任务流程

```
用户请求 → calculate_video_cost (计算成本)
         → reserve_credits (预留积分，幂等安全)
         → create_video_task (状态='queued')
         → log_event('credits_reserved') [日志]
         → 🔒 RPC lock_and_submit_yunwu (数据库级别行锁)
         │   ├─ FOR UPDATE 行锁
         │   ├─ 检查 yunwu_task_id
         │   │   ├─ 存在 → log_event('yunwu_create_skipped_idempotent') [证据]
         │   │   └─ 返回 already_submitted=true (防抖)
         │   ├─ 检查 submit_attempts (最多 3 次)
         │   ├─ 检查 submit_started_at (5 分钟超时)
         │   └─ 返回 allow_submit=true
         → log_event('yunwu_create_called') [日志]
         → createVideo() 云雾 API
         → log_event('yunwu_create_success') [日志]
         → UPDATE status='running', 保存 yunwu_task_id
         → 返回响应
```

### Webhook / Poll 处理流程（原子化 RPC）

```
POST /api/yunwu/webhook 或 GET /api/videos/[id]/poll
  ↓
查询任务状态
  ↓
┌─ 已是财务终态 (charged_at OR released_at NOT NULL)?
│  └─ YES → 直接返回（幂等）
│
└─ NO → 🔒 RPC process_video_task_completion (原子化终态推进)
      │   ├─ FOR UPDATE 行锁（数据库级别）
      │   ├─ 检查 charged_at/released_at
      │   │   └─ 已是终态 → 返回 already_processed=true
      │   ├─ 云雾 completed → capture_credits → UPDATE charged_at
      │   └─ 云雾 failed → release_credits → UPDATE released_at
      ↓
      log_event('credits_captured' 或 'credits_released') [日志]
```

---

## 验收证据查询（第三版）

### 证据 1: 服务端日志计数
```sql
-- 查询云雾 API 调用统计
SELECT * FROM yunwu_api_call_summary;

-- 预期结果（防抖生效）：
counter_name                | counter_value
----------------------------+--------------
yunwu_create_total          | 100
yunwu_create_success        | 50
yunwu_create_skipped_idempotent | 50  ← 说明 50 次重复请求被拦截
```

### 证据 2: 数据库日志
```sql
-- 查询幂等跳过记录
SELECT * FROM system_logs
WHERE event_type = 'yunwu_create_skipped_idempotent'
ORDER BY created_at DESC
LIMIT 10;

-- 查询云雾 API 调用记录
SELECT * FROM system_logs
WHERE event_type LIKE 'yunwu_create_%'
ORDER BY created_at DESC
LIMIT 20;
```

### 证据 3: 并发测试
```bash
# 快速连续发送相同请求 3 次
for i in {1..3}; do
  curl -X POST http://localhost:3000/api/videos \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer <TOKEN>" \
    -d '{"prompt":"测试","duration":10,"orientation":"landscape"}' &
done
wait

# 验证：
SELECT id, yunwu_task_id, status, submit_attempts FROM video_tasks WHERE idempotency_key = '<KEY>';
SELECT * FROM global_counters WHERE counter_name LIKE 'yunwu_create%';
```

**预期结果**：
- ✅ 云雾 API 只被调用一次
- ✅ `yunwu_create_skipped_idempotent` 计数 = 2（2 次被拦截）

---

## 前端重试策略（修正 6）

### 禁止的操作（会重复扣费/烧钱）
❌ **禁止自动重试 POST /api/videos**
- 前端不得在失败后自动重新提交 POST 请求
- 只允许用户手动点击"重新提交"按钮

### 允许的操作（安全）
✅ **允许自动重试 GET /api/videos/[id]/poll**
- 轮询端点支持自动重试
- 建议间隔：2-5 秒
- 建议超时：5 分钟

### 错误处理指南
```typescript
// ❌ 错误示例：自动重试 POST
async function createVideo(prompt: string) {
  try {
    const res = await fetch('/api/videos', { method: 'POST', body: ... })
  } catch (error) {
    // 不要自动重试！
    await createVideo(prompt)  // ❌ 会导致重复扣费
  }
}

// ✅ 正确示例：只允许手动重试
async function createVideo(prompt: string) {
  try {
    const res = await fetch('/api/videos', { method: 'POST', body: ... })
    if (!res.ok) {
      setShowRetryButton(true)  // 显示手动重试按钮
    }
  } catch (error) {
    setShowRetryButton(true)
  }
}

// ✅ 允许自动重试 poll
async function pollTaskStatus(taskId: string) {
  const maxAttempts = 60  // 5 分钟
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const res = await fetch(`/api/videos/${taskId}/poll`)
      const data = await res.json()
      if (data.data?.charged_at || data.data?.released_at) {
        return data  // 终态
      }
    } catch (error) {
      // 忽略错误，继续轮询
    }
    await sleep(5000)  // 5 秒间隔
  }
}
```

---

## 安全特性总结（第三版）

### 1. 云雾 API 防抖（一次且仅一次）
- ✅ **数据库级别 FOR UPDATE 行锁**（RPC 内部）
- ✅ 检查 yunwu_task_id 是否存在（幂等性）
- ✅ submit_started_at 防并发标记
- ✅ submit_attempts 限制（最多 3 次）
- ✅ (user_id, idempotency_key) 唯一约束

### 2. 积分幂等性
- ✅ reserve/capture/release 都支持幂等
- ✅ **独立财务字段**：charged_at/released_at
- ✅ CTE 原子事务：先插流水再更账户

### 3. 状态机完整性
- ✅ 统一状态机：queued/running/succeeded/failed/canceled
- ✅ **财务状态独立于 status 字符串**
- ✅ submit_started_at 提交追踪

### 4. 轮询/Webhook 幂等性
- ✅ **原子化 RPC 处理终态**（FOR UPDATE + capture/release 在同一事务）
- ✅ 检查 charged_at/released_at（财务终态）
- ✅ 已是终态直接返回，不重复操作

### 5. 日志和审计
- ✅ system_logs 表记录所有关键操作
- ✅ global_counters 全局计数器
- ✅ 可验证的防抖证据（yunwu_create_skipped_idempotent）

---

## 修正后的架构（第三版）

```
┌─────────────┐
│  客户端请求  │
└──────┬──────┘
       │
       ▼
┌──────────────────────────────────────────────────┐
│  POST /api/videos                                │
│  1. calculate_video_cost (计算成本)               │
│  2. reserve_credits (预留积分)                    │
│  3. log_event('credits_reserved') [日志]          │
│  4. create_video_task (状态='queued')             │
│  5. 🔒 RPC lock_and_submit_yunwu (数据库行锁)     │
│     - FOR UPDATE 行锁                             │
│     - 检查 yunwu_task_id (幂等)                   │
│     - 检查 submit_attempts (限制 3 次)            │
│     - 返回 allow_submit 或 already_submitted      │
│  6. log_event('yunwu_create_called') [日志]       │
│  7. createVideo() 云雾 API                        │
│  8. log_event('yunwu_create_success') [日志]      │
│  9. UPDATE status='running', 保存 yunwu_task_id    │
└──────────────────────────────────────────────────┘
       │
       ▼
┌──────────────────────────────────────────────────┐
│  状态推进（两种方式，互斥 + 原子化 RPC）            │
├──────────────────────────────────────────────────┤
│  方式 1: 客户端轮询                               │
│  GET /api/videos/[id]/poll                       │
│  - 检查 charged_at/released_at (幂等)             │
│  - 查询云雾 API                                   │
│  - 🔒 RPC process_video_task_completion           │
│    - FOR UPDATE 行锁                             │
│    - capture/release 在同一事务中                │
│    - 更新 charged_at/released_at                 │
│  - log_event('credits_captured/released') [日志]  │
├──────────────────────────────────────────────────┤
│  方式 2: Webhook 回调                            │
│  POST /api/yunwu/webhook                         │
│  - 检查 charged_at/released_at (幂等)             │
│  - 🔒 RPC process_video_task_completion           │
│    - FOR UPDATE 行锁（与 poll 竞态安全）          │
│    - capture/release 在同一事务中                │
│    - 更新 charged_at/released_at                 │
│  - log_event('credits_captured/released') [日志]  │
└──────────────────────────────────────────────────┘
```

---

## P0-2 验收标准（第三版）

### 必须满足：
1. ✅ 云雾 create 只调用一次（**数据库级别 RPC 行锁**）
2. ✅ 统一状态机 + **财务字段独立**（charged_at/released_at）
3. ✅ **原子化终态推进 RPC**（process_video_task_completion）
4. ✅ 数据库级别去重（**(user_id, idempotency_key) 唯一约束**）
5. ✅ 日志追踪 + **可验收证据**（system_logs + global_counters）
6. ✅ 前端重试策略明确（**禁止 POST 自动重试**）

### 验收证据（三类）：
1. **服务端日志计数**：`SELECT * FROM global_counters WHERE counter_name LIKE 'yunwu_create%';`
2. **数据库证据**：`SELECT * FROM system_logs WHERE event_type = 'yunwu_create_skipped_idempotent';`
3. **并发证据**：执行并发测试，验证 `yunwu_create_skipped_idempotent > 0`

---

## 文件修改清单（第三版）

**新增 Migration 文件：**
- `supabase/migrations/009_add_financial_tracking_and_dedup.sql` - 财务字段 + 唯一约束
- `supabase/migrations/010_rpc_lock_and_submit_yunwu.sql` - 行锁 RPC
- `supabase/migrations/011_rpc_process_video_task_completion.sql` - 终态推进 RPC
- `supabase/migrations/012_add_logging_and_counters.sql` - 日志表 + 计数器

**修改文件：**
- `src/app/api/videos/route.ts` - 使用 lock_and_submit_yunwu RPC + 日志
- `src/app/api/videos/[id]/poll/route.ts` - 使用 process_video_task_completion RPC
- `src/app/api/yunwu/webhook/route.ts` - 使用 process_video_task_completion RPC
- `P0-2-VERIFICATION.md` - 本文档（第三版）

---

## P0-2 状态：✅ 第三版修正完成，待复审

所有 6 个必修项已修正：
- ✅ 必修 1: 数据库级别行锁 RPC（lock_and_submit_yunwu）
- ✅ 必修 2: 统一状态机 + 财务字段独立（charged_at/released_at）
- ✅ 必修 3: 原子化终态推进 RPC（process_video_task_completion）
- ✅ 必修 4: 数据库级别去重（唯一约束 + submit_attempts）
- ✅ 必修 5: 日志追踪 + 可验收证据
- ✅ 必修 6: 前端重试策略明确

**验收标准：**
1. 并发测试：云雾 API 只调用一次
2. 日志证据：yunwu_create_skipped_idempotent > 0
3. 财务字段：charged_at/released_at 独立判断
4. Webhook + Poll 竞态测试：只能有一个执行 capture/release

**待用户按同一标准复审。**
