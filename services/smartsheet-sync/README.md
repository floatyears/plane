# Plane ↔ 智能表格双向同步服务 (`smartsheet-sync`)

面向**纯内网部署 Plane** 的轻量级零依赖 Node.js 22 同步微服务，支持在「企业微信智能表格 / 腾讯文档智能表格（Webhook/HiFlow）」与「Plane」之间建立双向 Bug 联动、截图同步与 Bug 关联关系自动连线，同时内置 `.xlsx` 一次性含图导入接口。

## 架构说明（纯内网模式）

```text
[智能表格（企微 / 腾讯文档）]
    │  ▲
    │  │  出站 HTTPS（内网可直接访问公网）
    │  │  - 企微智能表格 API 定时拉取 & update_records 回写
    │  │  - 或腾讯文档智能表格「接收外部数据」Webhook 回写
    ▼  │
┌────────────────────────────────────────────┐
│  smartsheet-sync (Docker 内网 :8080 / 宿主机 :8082) │
│   - /webhooks/plane       接收 Plane 状态/评论变更  │
│   - /webhooks/smartsheet  可选：接收 HiFlow/SCF 推送│
│   - /sync/trigger         手动触发一次拉取同步      │
│   - /import/xlsx          一次性导入 .xlsx（含截图）│
│   - /health & /status     健康检查与同步统计        │
└────────────────────────────────────────────┘
    │  ▲
    │  │  Docker 内网互通（无需公网）
    ▼  │
[Plane API http://api:8000]  ──(Workspace Webhook)──▶ http://smartsheet-sync:8080/webhooks/plane
```

## 快速启用步骤

### 1. 部署新服务
在仓库根目录运行：
```powershell
# 仅增量构建并启动 smartsheet-sync（以及刷新 docker-compose 配置）
.\deploy.cmd -Target 115 -Services smartsheet-sync -SkipPullInfra
```
> 首次启动前如果尚未填写 `.env` 里的 API 密钥，容器会以待机状态正常启动，访问 `http://192.168.0.115:8082/health` 可查看当前配置就绪状态。

### 2. 配置目标机 `.env`
编辑远端 `C:\Projects\plane\.env`（已有 `.env` 不会被 `deploy.cmd` 覆盖），确保包含：

```env
# 允许 Plane Worker 向同网络容器发 Webhook（重要！）
WEBHOOK_ALLOWED_HOSTS=smartsheet-sync

# Plane 连接信息（在 Plane 个人设置 -> API Tokens 生成）
PLANE_API_KEY=plane_api_xxxxxxxx
PLANE_WORKSPACE_SLUG=your-workspace-slug
PLANE_PROJECT_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
PLANE_WEBHOOK_SECRET=your-plane-webhook-secret

# 通用同步配置
SYNC_SOURCE_DOC_URL=https://docs.qq.com/sheet/DRHhXZFVjSGxWVGVa
SYNC_DIRECTION=bidirectional
SYNC_POLL_INTERVAL_SECONDS=60
SYNC_ADMIN_TOKEN=pick-a-local-admin-token
```

#### 选择 A：企业微信智能表格（纯内网免公网推荐）
```env
SMARTSHEET_ADAPTER=wecom
WECOM_CORP_ID=wwxxxxxxxxxxxx
WECOM_CORP_SECRET=xxxxxxxxxxxxxxxx
WECOM_DOC_ID=dcxxxxxxxxxxxx
# 可选：不填则默认取第一个子表
WECOM_SHEET_TITLE=剑与轮回项目管理表
```

#### 选择 B：腾讯文档智能表格 + 「接收外部数据」Webhook（或配合 HiFlow / 腾讯云 SCF）
```env
SMARTSHEET_ADAPTER=tencent-webhook
# 在智能表格右上角开启「接收外部数据」拿到的 Webhook URL
TENCENT_SMARTSHEET_WEBHOOK_URL=https://docs.qq.com/dop-api/opendoc?...
TENCENT_SMARTSHEET_WEBHOOK_FORMAT=smartsheet
# 如果后续通过 HiFlow / SCF / 内网穿透反向推送到 /webhooks/smartsheet，设置共享密钥
SMARTSHEET_WEBHOOK_SECRET=pick-a-shared-secret
```

改完 `.env` 后重启相关容器生效：
```powershell
docker compose -f docker-compose.deploy.yml --env-file .env up -d api worker smartsheet-sync
```

### 3. 在 Plane 配置回写 Webhook
进入 Plane 的 **Workspace Settings → Webhooks → Add Webhook**：
- **URL**：`http://smartsheet-sync:8080/webhooks/plane`
- **Secret Key**：填 `.env` 里的 `PLANE_WEBHOOK_SECRET`
- **Events**：勾选 **Work Items (Issues)** 和 **Comments**

之后只要开发在 Plane 修改状态（如 `In Progress` / `Done`）或新增评论，就会自动防循环校验后回写到智能表格对应记录的「当前状态 / 开发反馈 / Plane链接」列。

---

## 浏览器可视化导入 / 导出 `.xlsx`（最简单，无需命令行）

部署并配置好 Plane 4 项基础参数（`PLANE_API_KEY`、`PLANE_WORKSPACE_SLUG`、`PLANE_PROJECT_ID`、`SYNC_ADMIN_TOKEN`）后，直接用浏览器打开：

- **内网页面地址**：`http://192.168.0.115:8082/`

页面支持：
1. **拖放 `.xlsx` 一键导入 Plane**：自动按 `BUG编号` 去重增量更新、自动提取单元格内嵌截图（`DISPIMG`）和浮动截图上传、自动拆解开发反馈评论、自动建立 Bug 关联、自动挂载原腾讯文档链接；
2. **一键从 Plane 导出最新 `.xlsx`**：下载含最新状态、负责人、开发反馈评论与 Plane 链接的标准 Excel 表格，可直接发群或回写腾讯文档；
3. **查看最近同步记录与统计**。

也同样保留命令行 `curl` 导入方式：

```powershell
curl.exe -X POST "http://192.168.0.115:8082/import/xlsx" `
  -H "X-Sync-Token: your-admin-token" `
  -H "Content-Type: application/octet-stream" `
  --data-binary "@剑与轮回项目管理表.xlsx"
```

## Bug 关联自动建立规则

同步引擎分两阶段执行（先全部建单/更新并记录 `BUG编号 -> Plane UUID`，再批量建立关系）：
1. **显式列**：在表格中可按需新增 `关联BUG`、`阻塞BUG`、`被阻塞BUG`、`重复BUG`、`父BUG` 列（多条用逗号分隔，如 `BUG-1001, BUG-1002`）。
2. **备注自动识别**：默认开启解析「备注」里的 `BUG-xxxx`：
   - 出现 `重复 BUG-1001` / `同 BUG-1001` → 建立 `duplicate` 关系
   - 出现 `阻塞 BUG-1002` → 建立 `blocking` 关系
   - 出现 `被 BUG-1003 阻塞` → 建立 `blocked_by` 关系
   - 其他提及 `BUG-1004` → 建立 `relates_to` 关系

## 自定义列名 / 状态 / 负责人映射

支持通过环境变量 JSON 覆盖（如 `SYNC_ASSIGNEE_MAP_JSON='{"吕鸣涛":"lvm@company.com"}'`、`SYNC_STATE_MAP_JSON`、`SYNC_COLUMN_MAP_JSON`），或参考 [mapping.example.json](./mapping.example.json) 挂载自定义 `SYNC_MAPPING_FILE`。
