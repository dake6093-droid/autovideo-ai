# P1 技术债记录

## 记录时间

2025-01-07（P1 前端验收通过）

## 已知技术债

### 债务 1: idempotency_key 页面刷新稳定性问题

**当前实现**：
- 前端生成 `idempotency_key` 的格式：`video_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`
- 存储位置：React state (`currentIdempotencyKey`)
- 稳定范围：仅在页面生命周期内（单次访问会话）

**问题**：
- 页面刷新后 state 重置，用户手动重试会生成新的 `idempotency_key`
- 浏览器崩溃/异常关闭场景下，用户重新打开页面会生成新的 key
- 可能导致同一逻辑操作创建多个任务（虽然后端数据库去重仍会拦截）

**影响**：
- 低风险：后端有 `(user_id, idempotency_key)` 唯一约束作为最后防线
- 用户体验：极端情况下可能看到"任务已存在"提示

**未来改进方案**（按优先级）：
1. **方案 1（推荐）**：使用业务哈希而非随机值
   ```typescript
   // 基于 prompt + 参数的哈希，相同输入生成相同 key
   const contentHash = await crypto.subtle.digest(
     'SHA-256',
     new TextEncoder().encode(`${prompt}_${duration}_${orientation}_${size}`)
   )
   const key = `video_${Array.from(new Uint8Array(contentHash)).slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('')}`
   ```
   - 优点：页面刷新后相同输入仍生成相同 key
   - 缺点：需要修改输入后才能重试

2. **方案 2**：localStorage 持久化
   ```typescript
   // 生成 key 后存储到 localStorage
   const key = generateIdempotencyKey()
   localStorage.setItem(`pending_video_${Date.now()}`, JSON.stringify({
     key,
     prompt,
     timestamp: Date.now()
   }))
   // 提交成功后清除
   ```
   - 优点：刷新后仍可恢复
   - 缺点：需要清理过期 key，可能积累垃圾数据

3. **方案 3**：服务端会话管理
   - 使用 Redis/session 存储用户的 pending requests
   - 优点：服务端完全控制
   - 缺点：增加服务端复杂度

**当前阶段处理**：
- 接受当前实现（基于 state 的防连点）
- 依赖后端唯一约束作为最后防线
- P2/P3 阶段视需求决定是否改进

---

### 债务 2: 未做高并发/压测级 runtime 证据验证

**当前验证级别**：
- ✅ 逻辑级验证：代码审查确认防连点逻辑正确
- ✅ 手动测试：正常使用场景下连点不会重复创建
- ❌ 压测级验证：未进行 100 QPS 并发测试
- ❌ 网络异常模拟：未测试极端网络条件（丢包、延迟、重试）

**已知风险**：
- 浏览器并发请求限制（通常 6 个/域）
- Node.js 事件循环可能的竞态条件
- 数据库连接池在高并发下的表现

**影响**：
- 中风险：正常用户场景下不会触发，极端高并发场景可能有问题
- 用户体验：日常使用不受影响，高峰时段可能出现偶发问题

**未来验证方案**（按优先级）：
1. **方案 1（推荐）**：集成测试
   ```typescript
   // 使用 Playwright/Puppeteer 模拟真实用户连点
   test('连点 5 次只创建 1 个任务', async ({ page }) => {
     for (let i = 0; i < 5; i++) {
       await page.click('#create-video-button')
     }
     await waitFor(1000)
     const tasks = await getVideoTasks()
     expect(tasks.length).toBe(1)
   })
   ```

2. **方案 2**：压测工具
   - 使用 k6/Artillery 进行负载测试
   - 模拟 100 并发用户同时点击
   - 验证数据库唯一约束是否生效

3. **方案 3**：监控和日志
   - 添加服务端监控：记录 `yunwu_create_skipped_idempotent` 计数
   - 验证生产环境防抖效果
   - P0-2 已实现日志系统（Migration 012）

**当前阶段处理**：
- 接受当前实现，依赖 P0-2 数据库级别 RPC 行锁
- P2/P3 阶段根据实际并发需求决定是否压测
- 通过日志监控生产环境表现

---

## 验收通过记录

**P1 前端验收标准**（已全部通过）：
1. ✅ 终态判断用 `status` 而非 `charged_at/released_at`
2. ✅ 防连点从"全局锁"改为"同一次提交的锁"
3. ✅ idempotency_key 由前端生成并传入后端
4. ✅ 轮询在进入终态后立即停止

**验收证据**：
- 代码审查通过
- 逻辑验证通过
- 手动测试通过

**进入 P2 的前提条件**：
- 上述技术债已记录在案
- P2 阶段如遇高并发场景，优先验证债务 2
- P2 阶段如遇用户反馈"任务重复"，优先改进债务 1

---

## 附录：关键代码位置

### 前端 idempotency_key 生成
- 文件：`src/app/app/videos/page.tsx`
- 行号：196-197, 209
- 代码：
  ```typescript
  const key = `video_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`
  setCurrentIdempotencyKey(key)
  // ... POST 时传入
  idempotency_key: key
  ```

### 后端接受前端 key
- 文件：`src/app/api/videos/route.ts`
- 行号：90, 125
- 代码：
  ```typescript
  const { idempotency_key: clientKey } = body
  const idempotencyKey = clientKey || generateIdempotencyKey(user.id, 'video_task')
  ```

### 终态判断
- 文件：`src/app/app/videos/page.tsx`
- 行号：74-76, 158, 473
- 代码：
  ```typescript
  !['succeeded', 'failed', 'canceled'].includes(v.status)
  ```

### 防连点逻辑
- 文件：`src/app/app/videos/page.tsx`
- 行号：50, 289, 439
- 代码：
  ```typescript
  const [currentIdempotencyKey, setCurrentIdempotencyKey] = useState<string | null>(null)
  const isCreating = currentIdempotencyKey !== null
  disabled={isCreating || isInsufficientCredits}
  ```

### 轮询停止逻辑
- 文件：`src/app/app/videos/page.tsx`
- 行号：156-163
- 代码：
  ```typescript
  if (['succeeded', 'failed', 'canceled'].includes(updatedTask.status)) {
    pollingTasksRef.current.delete(taskId)
    pollAttemptsRef.current.delete(taskId)
    pollStartTimeRef.current.delete(taskId)
  }
  ```
