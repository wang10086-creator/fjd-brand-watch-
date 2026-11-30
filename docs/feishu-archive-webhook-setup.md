# 方案 A：飞书日报归档自动化 Webhook 接线说明

> 本方案不需要个人账号、不需要新建全租户飞书自建应用、不扩大文档分享范围，也不依赖本机常开。仅需在飞书侧配置一条自动化流程，并在 GitHub Repository Secrets 中新增一个 `FEISHU_ARCHIVE_WEBHOOK`。

## 1. GitHub 侧配置（仅 1 个 Secret）

在仓库 `Settings → Secrets and variables → Actions → Repository secrets` 新增：
- 名称：`FEISHU_ARCHIVE_WEBHOOK`
- 值：飞书自动化流程生成的 Webhook 地址（允许官方域名 `https://fjdynamics.feishu.cn/base/workflow/webhook/event/...`、`https://www.feishu.cn/flow/api/trigger-webhook/...` 或 `https://open.feishu.cn/anycross/trigger/callback/...`，禁止含查询参数或凭据）。
- **注意**：不要把真实 Webhook 地址粘贴到代码、日志、公开文档或聊天中。

## 2. GitHub 下游发送的固定 JSON 契约

`cloud/downstream-archive.mjs`（[`createWebhookArchiveAdapter`](../cloud/downstream-archive.mjs)）在保存 `creating` 状态后，携带 `Client-Token: archive:<report_day>:<checksum16>` 向 `FEISHU_ARCHIVE_WEBHOOK` 发送：

```json
{
  "protocol": "fjd-daily-archive-webhook-v1",
  "idempotency_key": "archive:2026-11-27:12d75383ed02a752",
  "report_day": "2026-11-27",
  "formal_checksum": "<64位SHA-256>",
  "title": "2026-11-27｜丰疆品牌监控文字日报",
  "overview_url": "https://fjdynamics.feishu.cn/docx/UZzZdC44dolRAqx2lFbcp4yKnVc",
  "source_table_id": "tblUcSezDdVSfWsa",
  "manifest_url": "https://raw.githubusercontent.com/wang10086-creator/fjd-brand-watch-/<commit40>/daily-text/2026-11-27/manifest.json",
  "body_url": "https://raw.githubusercontent.com/wang10086-creator/fjd-brand-watch-/<commit40>/daily-text/2026-11-27/body.md",
  "body_sha256": "<64位SHA-256>",
  "body_utf8_bytes": 4667,
  "body_characters": 2559,
  "body_markdown": "# 2026-11-27｜丰疆品牌监控文字日报\n\n...",
  "counts": { "new": 4, "changed": 2, "unique": 6, "repeat": 8 },
  "coverage": { "total": 414, "searched": 31, "failedOnly": 5, "unattempted": 371, "pendingOnly": 7, "queries": 45, "success": 31, "failed": 5, "failureReasons": [] }
}
```

## 3. 飞书自动化流程建议节点（严格按归属日单篇）

1. **触发器**：Webhook 接收上述 JSON。
2. **查重节点（防重创新文档）**：在归档索引表 `tblUcSezDdVSfWsa` 按 `日报归属日 == {{report_day}}` 查找记录。
   - 若**已命中 1 条且归档状态为成功终态**：**跳过新建文档**，直接回读该条 `record_id` 与 `飞书文档链接`。
   - 若**命中多条**：停止并告警，不新建文档。
3. **仅 0 命中时新建正式文档**：
   - 在现有日报归档目录（总览 `UZzZdC44dolRAqx2lFbcp4yKnVc` 所在目录）新建云文档，标题使用 `{{title}}`，正文写入 `{{body_markdown}}`（确保包含日期标题、关键数字、全部原始链接及末尾 `formal_checksum`）。
   - 保持原目录默认权限，不扩大分享范围。
   - 在 `tblUcSezDdVSfWsa` 新增记录，写入 `日报归属日 = {{report_day}}`、`飞书文档链接 = 新建文档 URL`、`归档状态 = archived`。
4. **回读并回填公开索引（支持手动或方案 A 全自动带链接推群）**：
   - **方式一（方案 A 推荐：归档完成自动回填索引 + 自动带当日文档链接推群）**：
     1. 在 GitHub `Settings → Developer settings → Personal access tokens → Fine-grained tokens` 生成一枚最小权限免费 Token：
        - Repository access：**Only select repositories** → 仅勾选 `wang10086-creator/fjd-brand-watch-`
        - Repository permissions：仅设置 **Actions: Read and write**（其余权限全部保持 `No access`）
        - 建议设置 90 天有效期并定期轮换；仅保存在飞书自动化「发送 HTTP 请求」节点的请求头中，**严禁**写入多维表格单元格、Git 仓库、日志或公开文档。
     2. 在飞书日报归档自动化「新增记录（`tblUcSezDdVSfWsa`）」之后添加内置 **「发送 HTTP 请求」** 节点：
        - 方法：`POST`
        - URL：`https://api.github.com/repos/wang10086-creator/fjd-brand-watch-/actions/workflows/fjd-downstream-delivery.yml/dispatches`
        - 请求头（Headers）：
          - `Authorization`: `Bearer <你的最小权限 Fine-grained PAT>`
          - `Accept`: `application/vnd.github+json`
          - `X-GitHub-Api-Version`: `2022-11-28`
          - `Content-Type`: `application/json`
        - 请求体（Body，JSON，全扁平字符串字段免转义）：
          ```json
          {
            "ref": "main",
            "inputs": {
              "mode": "archive-and-send",
              "report_day": "{{触发器.report_day}}",
              "confirm_checksum": "{{触发器.formal_checksum}}",
              "archive_record_id": "{{新增记录.记录ID}}",
              "archive_document_url": "{{创建文档.文档链接}}"
            }
          }
          ```
        - GitHub Actions 收到回调后会强制校验 `report_day` 为当日、`confirm_checksum` 与封版一致、`archive_record_id` 与 `https://fjdynamics.feishu.cn/docx/<token>` 合法（自动剥离 `?from=...` 参数），原子写入 `assets/feishu-daily-archives.json` 并自动触发 Pages 同步，然后立即向飞书群发送带「查阅当日日报」直达按钮的原版卡片；同一归属日与版本严格仅发一次，重复回调零重发。
   - **方式二（手动单步补索引 + 人工确认发群）**：核对新建文档正文、关键数字和链接无误后，在 GitHub Actions 运行 `丰疆下游交付（入表→归档→简报）` 选择 `mode=index-backfill`（支持填 `archive_receipt` JSON 或直接填扁平字段 `archive_record_id` + `archive_document_url`），随后执行 `mode=confirm-send` 发群。

## 4. 幂等与验收边界

- 飞书 Webhook 返回 `HTTP 200 / code=0` 仅在加密状态中记为 `accepted-unverified`，**不会标为已归档，也不会在下一次运行中重复触发新建**。
- `mode=archive-and-send` 跳过 Stage 1（不影响定时 `preview` 槽位继续处理剩余新线索与截图），强制关闭 `allowPendingArchive`，仅在当日封版校验与 `assets/feishu-daily-archives.json` 归档索引均核验通过后才发送群简报，且严禁回补历史日期发群。
- 只有当 `assets/feishu-daily-archives.json` 已落地对应 `report_day` 的唯一合法飞书文档链接（或经过同步正文回读校验通过）后，阶段 2 才升级为 `verified`，阶段 3 群简报随之渲染可点击的「查阅当日日报」按钮。

## 5. 告别 GitHub Cron 延迟：上游完成自动联动 + 飞书每日 09:32 准点触发

- **仓库侧自动联动（已上线）**：`.github/workflows/fjd-downstream-delivery.yml` 已接入 `workflow_run: [丰疆云端监控]`（带零写入 `seal_gate` 预检，未封版时约 6 秒退出，一旦当日封版即秒级拉起 Stage 1 最多 5 条线索入表+截图与 Stage 2 触发飞书归档）。
- **飞书侧每日 09:32 免费准点触发（消除 GitHub 免费定时器 3～7 小时积压）**：
  - 在飞书多维表格新增一条自动化流程（如 `丰疆日报 09:32 准点封版触发`）：
    1. **触发条件**：定时触发 → 每天 **09:32**（北京时间 UTC+8）
    2. **执行操作**：发送 HTTP 请求
       - 方法：`POST`
       - URL：`https://api.github.com/repos/wang10086-creator/fjd-brand-watch-/actions/workflows/fjd-cloud.yml/dispatches`
       - 请求头（直接复用上述同一枚 `Actions: Read and write` Fine-grained PAT）：
         - `Authorization`: `Bearer <你的最小权限 Fine-grained PAT>`
         - `Accept`: `application/vnd.github+json`
         - `X-GitHub-Api-Version`: `2022-11-28`
         - `User-Agent`: `fjd-feishu-schedule-trigger`
         - `Content-Type`: `application/json`
       - 请求体（JSON）：
         ```json
         {
           "ref": "main",
           "inputs": {
             "operation": "auto"
           }
         }
         ```
  - 每天 09:32 飞书准点触发 `workflow_dispatch`（秒级启动）→ `fjd-cloud.yml` 封版 → `workflow_run` 秒级拉起下游入表+归档 → 飞书建完文档回调 `archive-and-send` 自动补索引并发群简报。

