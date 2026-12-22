export function renderWebUiHtml(config) {
  const defaultDocUrl = (config.sourceDocUrl || "").replace(/"/g, "&quot;");
  const requireToken = Boolean(config.adminToken);
  const workspaceSlug = (config.plane.workspaceSlug || "未配置").replace(/</g, "&lt;");
  const projectId = (config.plane.projectId || "未配置").replace(/</g, "&lt;");
  const planeWebUrl = (config.plane.webUrl || "").replace(/"/g, "&quot;");

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Plane BUG Excel 导入与导出</title>
  <style>
    :root {
      --bg: #0f172a;
      --panel: #1e293b;
      --panel-2: #162032;
      --border: #334155;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --accent: #3b82f6;
      --accent-hover: #2563eb;
      --green: #10b981;
      --amber: #f59e0b;
      --red: #ef4444;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .wrap {
      max-width: 1060px;
      margin: 0 auto;
      padding: 28px 20px 64px;
    }
    header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 24px;
      padding-bottom: 18px;
      border-bottom: 1px solid var(--border);
    }
    h1 {
      margin: 0;
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .subtitle {
      color: var(--muted);
      font-size: 13px;
      margin-top: 4px;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: var(--panel);
    }
    .pill {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      margin-left: 6px;
      vertical-align: middle;
    }
    .pill.req { background: rgba(239, 68, 68, 0.16); color: #fca5a5; }
    .pill.key { background: rgba(59, 130, 246, 0.18); color: #93c5fd; }
    .pill.img { background: rgba(16, 185, 129, 0.16); color: #6ee7b7; }
    .pill.cache { background: rgba(16, 185, 129, 0.16); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.35); }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--muted);
    }
    .dot.ok { background: var(--green); }
    .dot.warn { background: var(--amber); }
    .dot.err { background: var(--red); }

    .grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 18px;
    }
    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 20px;
    }
    .card h2 {
      margin: 0 0 6px;
      font-size: 16px;
      font-weight: 600;
    }
    .card p.desc {
      margin: 0 0 16px;
      color: var(--muted);
      font-size: 13px;
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
    }
    .field {
      flex: 1 1 220px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    label {
      font-size: 12px;
      color: var(--muted);
      font-weight: 500;
    }
    input[type="text"], input[type="password"], select {
      width: 100%;
      padding: 8px 11px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--panel-2);
      color: var(--text);
      font-size: 13px;
      outline: none;
    }
    input[type="text"]:focus, input[type="password"]:focus, select:focus {
      border-color: var(--accent);
    }
    .dropzone {
      border: 2px dashed var(--border);
      border-radius: 12px;
      padding: 26px 18px;
      text-align: center;
      cursor: pointer;
      transition: border-color 0.15s, background 0.15s;
      background: rgba(15, 23, 42, 0.45);
      margin-bottom: 14px;
    }
    .dropzone.dragover {
      border-color: var(--accent);
      background: rgba(59, 130, 246, 0.12);
    }
    .dropzone .title {
      font-size: 15px;
      font-weight: 600;
      margin-bottom: 6px;
    }
    .dropzone .hint {
      font-size: 12px;
      color: var(--muted);
    }
    .dropzone .picked {
      margin-top: 10px;
      font-size: 13px;
      color: var(--green);
      font-weight: 600;
    }
    .check-row {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      align-items: center;
      margin: 12px 0 16px;
      font-size: 13px;
      color: var(--muted);
    }
    .check-row label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--text);
      cursor: pointer;
      font-size: 13px;
    }
    button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 10px 18px;
      border-radius: 8px;
      border: none;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      transition: opacity 0.15s, background 0.15s;
    }
    button.sm {
      padding: 6px 11px;
      font-size: 12px;
    }
    button:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .btn-primary { background: var(--accent); color: #fff; }
    .btn-primary:hover:not(:disabled) { background: var(--accent-hover); }
    .btn-secondary { background: #334155; color: var(--text); }
    .btn-secondary:hover:not(:disabled) { background: #475569; }
    .btn-green { background: var(--green); color: #052e16; }
    .btn-green:hover:not(:disabled) { opacity: 0.9; }

    .mapper-box {
      margin-top: 16px;
      margin-bottom: 16px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--panel-2);
      padding: 16px;
    }
    .mapper-head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      margin-bottom: 12px;
    }
    .mapper-head h3 {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
    }
    .group-title {
      font-size: 12px;
      font-weight: 700;
      color: #93c5fd;
      margin: 14px 0 6px;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .mapper-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    .mapper-table th, .mapper-table td {
      padding: 8px 10px;
      border-bottom: 1px solid rgba(51, 65, 85, 0.7);
      vertical-align: middle;
    }
    .mapper-table th {
      font-size: 12px;
      color: var(--muted);
      font-weight: 600;
      text-align: left;
    }
    .mapper-table td.col-field { width: 28%; }
    .mapper-table td.col-select { width: 32%; }
    .mapper-table td.col-sample {
      width: 40%;
      font-size: 12px;
      color: var(--muted);
      word-break: break-word;
    }
    .field-sub {
      display: block;
      font-size: 11px;
      color: var(--muted);
      margin-top: 2px;
    }
    .sample-chip {
      display: inline-block;
      background: rgba(15, 23, 42, 0.75);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 2px 7px;
      margin: 2px 4px 2px 0;
      color: #cbd5e1;
      max-width: 100%;
    }
    .sample-img {
      color: #6ee7b7;
      border-color: rgba(16, 185, 129, 0.4);
    }

    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(115px, 1fr));
      gap: 10px;
      margin-top: 14px;
    }
    .stat {
      background: var(--panel-2);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px 12px;
    }
    .stat .k { font-size: 11px; color: var(--muted); }
    .stat .v { font-size: 20px; font-weight: 700; margin-top: 2px; }
    .v.green { color: var(--green); }
    .v.amber { color: var(--amber); }
    .v.red { color: var(--red); }

    .msg {
      margin-top: 12px;
      padding: 10px 12px;
      border-radius: 8px;
      font-size: 13px;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .msg.ok { background: rgba(16, 185, 129, 0.12); border: 1px solid rgba(16, 185, 129, 0.4); color: #a7f3d0; }
    .msg.err { background: rgba(239, 68, 68, 0.12); border: 1px solid rgba(239, 68, 68, 0.4); color: #fecaca; }
    .msg.info { background: rgba(59, 130, 246, 0.12); border: 1px solid rgba(59, 130, 246, 0.4); color: #bfdbfe; }

    table.history {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      margin-top: 10px;
    }
    table.history th, table.history td {
      text-align: left;
      padding: 8px 10px;
      border-bottom: 1px solid var(--border);
    }
    table.history th { color: var(--muted); font-weight: 600; }
    a { color: #60a5fa; text-decoration: none; }
    a:hover { text-decoration: underline; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>Plane BUG Excel 导入 / 导出工具</h1>
        <div class="subtitle">
          工作区：<strong>${workspaceSlug}</strong> · 项目 ID：<code>${projectId}</code>
          ${planeWebUrl ? `· <a href="${planeWebUrl}" target="_blank" rel="noreferrer">打开 Plane ↗</a>` : ""}
        </div>
      </div>
      <div class="badge" id="healthBadge">
        <span class="dot" id="healthDot"></span>
        <span id="healthText">检查服务状态...</span>
      </div>
    </header>

    <div class="grid">
      <div class="card ${requireToken ? "" : "hidden"}" id="authCard">
        <h2>访问口令（SYNC_ADMIN_TOKEN）</h2>
        <p class="desc">仅保存在当前浏览器本地，用于校验导入、表头解析与导出权限。</p>
        <div class="row">
          <div class="field">
            <input type="password" id="tokenInput" placeholder="请输入 .env 中配置的 SYNC_ADMIN_TOKEN" />
          </div>
          <button class="btn-secondary" id="saveTokenBtn" type="button">保存并刷新状态</button>
        </div>
      </div>

      <div class="card">
        <h2>1. 拖放 .xlsx → 可视化选择字段映射 → 导入 Plane</h2>
        <p class="desc">
          选择文件后会自动读取工作表、表头、样本行和图片列，并自动恢复你上次缓存的字段映射。既无有效描述/标题、也无截图的空占位行会自动跳过。支持最大 300MB。
        </p>

        <div class="dropzone" id="dropzone">
          <input type="file" id="fileInput" accept=".xlsx" class="hidden" />
          <div class="title">点击选择或拖拽 .xlsx 文件到这里</div>
          <div class="hint">自动识别单元格内嵌图（DISPIMG）与浮动截图 · 支持可视化调整每列映射并记忆选择</div>
          <div class="picked hidden" id="pickedName"></div>
        </div>

        <div class="row" style="margin-bottom: 14px; align-items: flex-end;">
          <div class="field">
            <label for="workItemTypeSelect">导入工作项类型（Work Item Type）</label>
            <select id="workItemTypeSelect">
              <option value="">正在加载 Plane 工作项类型...</option>
            </select>
            <span class="field-sub" id="workItemTypeHint">导入时默认应用此类型（如 Bug / 需求 / 任务）；如果下方映射了「工作项类型」列，则优先按每行内容匹配。</span>
          </div>
          <button class="btn-secondary sm" id="refreshTypesBtn" type="button" style="height: 35px;">刷新类型列表</button>
        </div>

        <div id="inspectStatus" class="msg info hidden"></div>

        <div id="mapperPanel" class="mapper-box hidden">
          <div class="mapper-head">
            <div>
              <h3>
                字段映射配置
                <span class="pill cache hidden" id="cachePill">已自动恢复上次缓存</span>
              </h3>
              <div class="subtitle" id="sheetMetaText"></div>
            </div>
            <div class="row" style="gap: 8px;">
              <button class="btn-secondary sm" id="saveMapBtn" type="button">仅保存映射</button>
              <button class="btn-secondary sm" id="resetMapBtn" type="button">恢复自动匹配</button>
              <button class="btn-secondary sm" id="clearMapBtn" type="button">全部清空</button>
            </div>
          </div>

          <div class="row" style="margin-bottom: 12px;">
            <div class="field">
              <label for="sheetSelect">选择工作表（Sheet）</label>
              <select id="sheetSelect"></select>
            </div>
            <div class="field">
              <label for="docUrlInput">原腾讯文档链接（可选，自动挂到每条 Bug 的外部链接）</label>
              <input type="text" id="docUrlInput" value="${defaultDocUrl}" placeholder="https://docs.qq.com/sheet/..." />
            </div>
          </div>

          <div id="mapperGroups"></div>
        </div>

        <div class="check-row">
          <label>
            <input type="checkbox" id="forceCheck" />
            强制覆盖更新（即使文本未变化也按当前映射重新写入 Plane）
          </label>
        </div>

        <div class="row">
          <button class="btn-primary" id="importBtn" type="button" disabled>开始导入到 Plane（并记住当前映射）</button>
        </div>

        <div id="importStatus" class="msg info hidden"></div>
        <div id="importStats" class="stats hidden"></div>
        <div id="importErrors" class="msg err hidden"></div>
      </div>

      <div class="card">
        <h2>2. 从 Plane 一键导出最新 .xlsx</h2>
        <p class="desc">
          导出当前项目所有工作项（含 <code>BUG编号 / BUG标题 / 所属模块 / BUG等级 / 负责人 / 当前状态 / 备注 / 开发反馈 / Plane链接</code>），可用于发群同步或回写腾讯文档。
        </p>

        <div class="check-row">
          <label>
            <input type="checkbox" id="includeCommentsCheck" checked />
            导出 Plane 评论到「开发反馈」列
          </label>
        </div>

        <div class="row">
          <button class="btn-green" id="exportBtn" type="button">下载最新 BUG 列表 (.xlsx)</button>
        </div>
        <div id="exportStatus" class="msg hidden"></div>
      </div>

      <div class="card">
        <div class="row" style="justify-content: space-between; margin-bottom: 6px;">
          <h2 style="margin: 0;">3. 最近同步记录</h2>
          <button class="btn-secondary sm" id="refreshBtn" type="button">刷新</button>
        </div>
        <div id="historyArea" class="subtitle">加载中...</div>
      </div>
    </div>
  </div>

  <script>
    const TOKEN_STORAGE_KEY = "plane_sync_admin_token";
    const MAP_STORAGE_PREFIX = "plane_sync_col_map_v1:";
    const TYPE_STORAGE_KEY = "plane_sync_default_type_v1";

    const FIELD_GROUPS = [
      {
        title: "基础字段",
        fields: [
          { key: "bugKey", label: "BUG 编号", badge: "去重键", badgeCls: "key", desc: "写入 external_id，重复导入自动更新不建重单" },
          { key: "title", label: "BUG 标题", desc: "工作项标题（留空或与编号同列时，自动取「详细描述/备注」第一行）" },
          { key: "workItemType", label: "工作项类型（按行覆盖）", desc: "可选：Excel 中如有单独类型列（如 Bug / 需求 / 任务），每行优先按该列匹配，留空则使用上方选择的导入类型" },
          { key: "status", label: "当前状态", desc: "映射到 Plane 状态（如 待修复→Todo、已修复→Done）" },
          { key: "severity", label: "BUG 等级 / 优先级", desc: "严重→urgent、一般→medium、轻微→low" },
          { key: "module", label: "所属模块 / 系统", desc: "自动创建并关联 Plane Module 与 Label" },
          { key: "assignee", label: "负责人", desc: "按显示名 / 姓名 / 邮箱匹配项目成员" },
          { key: "foundDate", label: "发现日期", desc: "写入 start_date（支持日期格式或 Excel 序列号）" },
          { key: "foundVersion", label: "发现版本", desc: "写入描述并自动打上 发现:xxx 标签" },
          { key: "fixVersion", label: "修复版本", desc: "写入描述并自动打上 修复:xxx 标签" },
          { key: "isLegacy", label: "是否上期遗留", desc: "值为「是」时自动打上 上期遗留 标签" },
        ],
      },
      {
        title: "描述、评论与截图附件",
        fields: [
          { key: "remarks", label: "备注 / 详细描述", desc: "写入工作项正文，含「开发反馈：」时自动拆成评论" },
          { key: "devFeedback", label: "开发反馈（单独列）", desc: "自动作为 Plane 评论写入对应工作项" },
          { key: "screenshots", label: "问题截图", badge: "图片列", badgeCls: "img", desc: "自动提取单元格嵌图（DISPIMG）与浮动图并上传附件" },
          { key: "devScreenshots", label: "开发反馈截图", badge: "图片列", badgeCls: "img", desc: "自动提取开发反馈列里的所有截图上传附件" },
        ],
      },
      {
        title: "Bug 之间关联（可选，留空也可从备注中自动识别 BUG-xxxx）",
        fields: [
          { key: "relatesTo", label: "关联 BUG", desc: "填 BUG 编号（逗号分隔）→ relates_to" },
          { key: "parent", label: "父 BUG", desc: "填父级 BUG 编号 → 建立父子层级" },
          { key: "duplicate", label: "重复 BUG", desc: "填重复 BUG 编号 → duplicate" },
          { key: "blocking", label: "阻塞 BUG", desc: "填被当前 Bug 阻塞的编号 → blocking" },
          { key: "blockedBy", label: "被阻塞 BUG", desc: "填前置阻塞编号 → blocked_by" },
        ],
      },
    ];

    let selectedFile = null;
    let inspectedData = null;
    let currentColumnMap = {};
    let columnMetaByHeader = new Map();
    let availableWorkItemTypes = [];
    let selectedDefaultTypeId = "";
    let hasExplicitTypeSelection = false;

    const $ = (id) => document.getElementById(id);
    const tokenInput = $("tokenInput");
    const dropzone = $("dropzone");
    const fileInput = $("fileInput");
    const pickedName = $("pickedName");
    const importBtn = $("importBtn");
    const exportBtn = $("exportBtn");
    const sheetSelect = $("sheetSelect");
    const workItemTypeSelect = $("workItemTypeSelect");
    const workItemTypeHint = $("workItemTypeHint");

    function getToken() {
      return (tokenInput.value || localStorage.getItem(TOKEN_STORAGE_KEY) || "").trim();
    }

    function authHeaders(extra = {}) {
      const token = getToken();
      return token ? { ...extra, "X-Sync-Token": token } : extra;
    }

    function utf8ToBase64(str) {
      const bytes = new TextEncoder().encode(str);
      let bin = "";
      for (let i = 0; i < bytes.length; i += 1) {
        bin += String.fromCharCode(bytes[i]);
      }
      return btoa(bin);
    }

    function escapeHtml(s) {
      return String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function showMsg(el, kind, text) {
      el.className = "msg " + kind;
      el.textContent = text;
      el.classList.remove("hidden");
    }

    function loadLocalCachedMap(signature) {
      try {
        const raw =
          localStorage.getItem(MAP_STORAGE_PREFIX + signature) ||
          localStorage.getItem(MAP_STORAGE_PREFIX + "last");
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    }

    function saveLocalCachedMap(signature, columns) {
      try {
        const json = JSON.stringify(columns);
        localStorage.setItem(MAP_STORAGE_PREFIX + "last", json);
        if (signature) {
          localStorage.setItem(MAP_STORAGE_PREFIX + signature, json);
        }
      } catch {}
    }

    function loadLocalCachedType() {
      try {
        const val = localStorage.getItem(TYPE_STORAGE_KEY);
        return val === null ? null : val;
      } catch {
        return null;
      }
    }

    function saveLocalCachedType(typeId) {
      try {
        localStorage.setItem(TYPE_STORAGE_KEY, typeId == null ? "" : String(typeId));
      } catch {}
    }

    function renderWorkItemTypeOptions(preferredTypeId = null) {
      const types = availableWorkItemTypes || [];
      let html = '<option value="">— 跟随项目默认（不指定） —</option>';
      for (const t of types) {
        const tags = [];
        if (t.is_default) tags.push("项目默认");
        if (t.is_epic) tags.push("史诗");
        const suffix = tags.length > 0 ? "（" + tags.join(" / ") + "）" : "";
        html += '<option value="' + escapeHtml(t.id) + '">' + escapeHtml(t.name + suffix) + "</option>";
      }
      workItemTypeSelect.innerHTML = html;

      const validIds = new Set(types.map((t) => String(t.id)));
      let target = "";
      if (preferredTypeId !== null && preferredTypeId !== undefined) {
        target = preferredTypeId === "" || validIds.has(String(preferredTypeId)) ? String(preferredTypeId) : "";
      } else if (hasExplicitTypeSelection) {
        target = selectedDefaultTypeId === "" || validIds.has(String(selectedDefaultTypeId)) ? selectedDefaultTypeId : "";
      } else {
        const localSaved = loadLocalCachedType();
        if (localSaved !== null && (localSaved === "" || validIds.has(localSaved))) {
          target = localSaved;
        } else {
          const bugType = types.find((t) => String(t.name || "").trim().toLowerCase() === "bug");
          if (bugType) {
            target = String(bugType.id);
          }
        }
      }

      selectedDefaultTypeId = target;
      workItemTypeSelect.value = target;
    }

    async function loadWorkItemTypes(forceRefresh = false) {
      try {
        const query = forceRefresh ? "?refresh=1" : "";
        const res = await fetch("/work-item-types" + query, { headers: authHeaders() });
        if (res.status === 401) {
          workItemTypeSelect.innerHTML = '<option value="">请先输入访问口令后加载类型</option>';
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "HTTP " + res.status);
        }
        availableWorkItemTypes = Array.isArray(data.types) ? data.types : [];

        let preferred = null;
        if (!hasExplicitTypeSelection) {
          if (data.savedDefaultTypeId !== null && data.savedDefaultTypeId !== undefined) {
            preferred = data.savedDefaultTypeId;
          } else {
            const localSaved = loadLocalCachedType();
            if (localSaved !== null) {
              preferred = localSaved;
            } else if (data.configuredDefaultTypeId) {
              preferred = data.configuredDefaultTypeId;
            }
          }
        }

        renderWorkItemTypeOptions(preferred);

        if (!data.planeConfigured) {
          workItemTypeHint.textContent = "Plane API 尚未配置，暂时无法拉取项目工作项类型。";
        } else if (!data.isIssueTypeEnabled && availableWorkItemTypes.length === 0) {
          workItemTypeHint.textContent = "当前项目尚未启用工作项类型（可在 Plane 项目设置 → 工作项类型 中开启），导入将使用默认 Work Item。";
        } else if (availableWorkItemTypes.length === 0) {
          workItemTypeHint.textContent = "未获取到自定义工作项类型，将使用 Plane 默认类型。";
        } else {
          workItemTypeHint.textContent =
            "已从 Plane 加载 " + availableWorkItemTypes.length + " 个工作项类型；修改类型后重新导入同一表格会自动更新已有条目类型。";
        }
      } catch (err) {
        workItemTypeSelect.innerHTML = '<option value="">— 跟随项目默认（类型加载失败） —</option>';
        workItemTypeHint.textContent = "拉取工作项类型失败：" + err.message;
      }
    }

    function renderSampleHtml(headerName) {
      if (!headerName) {
        return '<span style="color:#64748b;">不导入此字段</span>';
      }
      const meta = columnMetaByHeader.get(headerName);
      if (!meta) return "";
      const parts = [];
      if (meta.imageCount > 0) {
        parts.push('<span class="sample-chip sample-img">检测到 ' + meta.imageCount + ' 张图片</span>');
      }
      for (const s of (meta.samples || []).slice(0, 2)) {
        parts.push('<span class="sample-chip">' + escapeHtml(s) + '</span>');
      }
      if (parts.length === 0) {
        return '<span style="color:#64748b;">前几行为空</span>';
      }
      return parts.join("");
    }

    function renderMapperUI() {
      if (!inspectedData) return;
      const container = $("mapperGroups");
      const headers = inspectedData.headers || [];

      const optionHtml = (selectedHeader) => {
        let html = '<option value="">— 不导入此字段 —</option>';
        for (const h of headers) {
          const meta = columnMetaByHeader.get(h);
          const suffix = meta && meta.imageCount > 0 ? "（" + meta.imageCount + " 张图）" : "";
          const sel = h === selectedHeader ? " selected" : "";
          html += '<option value="' + escapeHtml(h) + '"' + sel + '>' + escapeHtml(h + suffix) + "</option>";
        }
        return html;
      };

      let html = "";
      for (const group of FIELD_GROUPS) {
        html += '<div class="group-title">' + escapeHtml(group.title) + "</div>";
        html += '<table class="mapper-table"><thead><tr><th>Plane 目标字段</th><th>对应 Excel 列</th><th>前几行样本预览</th></tr></thead><tbody>';
        for (const f of group.fields) {
          const curVal = currentColumnMap[f.key] ?? "";
          const badge = f.badge ? '<span class="pill ' + f.badgeCls + '">' + f.badge + "</span>" : "";
          html +=
            "<tr>" +
            '<td class="col-field"><strong>' + escapeHtml(f.label) + "</strong>" + badge + '<span class="field-sub">' + escapeHtml(f.desc) + "</span></td>" +
            '<td class="col-select"><select data-field-key="' + f.key + '">' + optionHtml(curVal) + "</select></td>" +
            '<td class="col-sample" id="sample_' + f.key + '">' + renderSampleHtml(curVal) + "</td>" +
            "</tr>";
        }
        html += "</tbody></table>";
      }

      container.innerHTML = html;

      container.querySelectorAll("select[data-field-key]").forEach((sel) => {
        sel.addEventListener("change", () => {
          const key = sel.getAttribute("data-field-key");
          currentColumnMap[key] = sel.value;
          const sampleCell = $("sample_" + key);
          if (sampleCell) {
            sampleCell.innerHTML = renderSampleHtml(sel.value);
          }
          saveLocalCachedMap(inspectedData.headerSignature, currentColumnMap);
        });
      });
    }

    async function inspectSelectedFile(sheetName = "") {
      if (!selectedFile) return;
      importBtn.disabled = true;
      showMsg($("inspectStatus"), "info", "正在解析 " + selectedFile.name + " 的工作表与表头...");
      try {
        const query = sheetName ? "?sheet=" + encodeURIComponent(sheetName) : "";
        const res = await fetch("/inspect/xlsx" + query, {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/octet-stream" }),
          body: selectedFile,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "HTTP " + res.status);
        }

        inspectedData = data;
        columnMetaByHeader = new Map((data.columns || []).map((c) => [c.header, c]));

        // Populate sheet dropdown
        sheetSelect.innerHTML = (data.sheets || [])
          .map((s) => '<option value="' + escapeHtml(s) + '"' + (s === data.chosenSheet ? " selected" : "") + '>' + escapeHtml(s) + "</option>")
          .join("");

        // Prefer server cached/suggested columns; if server had no cache, check browser localStorage cache
        const merged = { ...(data.suggestedColumns || {}) };
        let restoredFromCache = Boolean(data.restoredFromCache);
        if (!restoredFromCache) {
          const localCached = loadLocalCachedMap(data.headerSignature);
          if (localCached && typeof localCached === "object") {
            const headerSet = new Set(data.headers || []);
            for (const [k, v] of Object.entries(localCached)) {
              if (v === "" || headerSet.has(v)) {
                merged[k] = v;
                restoredFromCache = true;
              }
            }
          }
        }
        currentColumnMap = merged;

        if (data.savedDefaultTypeId !== null && data.savedDefaultTypeId !== undefined) {
          hasExplicitTypeSelection = true;
          renderWorkItemTypeOptions(data.savedDefaultTypeId);
        }

        $("cachePill").classList.toggle("hidden", !restoredFromCache);
        $("cachePill").textContent = data.restoredExact
          ? "已自动恢复该表头的上次缓存"
          : restoredFromCache
            ? "已应用上次缓存映射"
            : "自动匹配";
        $("sheetMetaText").textContent =
          "当前工作表「" + data.chosenSheet + "」· 检测到 " + (data.headers || []).length + " 列、" + (data.totalDataRows ?? 0) + " 行数据";

        renderMapperUI();
        $("mapperPanel").classList.remove("hidden");
        $("inspectStatus").classList.add("hidden");
        importBtn.disabled = false;
      } catch (err) {
        showMsg($("inspectStatus"), "err", "解析表头失败：" + err.message);
        $("mapperPanel").classList.add("hidden");
        importBtn.disabled = true;
      }
    }

    function setFile(file) {
      if (!file) return;
      if (!file.name.toLowerCase().endsWith(".xlsx")) {
        showMsg($("inspectStatus"), "err", "请选择 .xlsx 格式的 Excel 文件（不要用 .csv，CSV 会丢失截图）");
        return;
      }
      selectedFile = file;
      const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
      pickedName.textContent = "已选择：" + file.name + " (" + sizeMb + " MB)";
      pickedName.classList.remove("hidden");
      $("importStatus").classList.add("hidden");
      $("importStats").classList.add("hidden");
      $("importErrors").classList.add("hidden");
      inspectSelectedFile("");
    }

    dropzone.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", (e) => setFile(e.target.files[0]));
    dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
    dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
    dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        setFile(e.dataTransfer.files[0]);
      }
    });

    sheetSelect.addEventListener("change", () => {
      if (selectedFile) {
        inspectSelectedFile(sheetSelect.value);
      }
    });

    workItemTypeSelect.addEventListener("change", () => {
      selectedDefaultTypeId = workItemTypeSelect.value;
      hasExplicitTypeSelection = true;
      saveLocalCachedType(selectedDefaultTypeId);
    });

    $("refreshTypesBtn").addEventListener("click", () => {
      loadWorkItemTypes(true);
    });

    $("saveMapBtn").addEventListener("click", async () => {
      if (!inspectedData) return;
      saveLocalCachedMap(inspectedData.headerSignature, currentColumnMap);
      saveLocalCachedType(workItemTypeSelect.value);
      try {
        const res = await fetch("/mapping", {
          method: "PUT",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            headerSignature: inspectedData.headerSignature,
            columns: currentColumnMap,
            defaultTypeId: workItemTypeSelect.value,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "HTTP " + res.status);
        $("cachePill").classList.remove("hidden");
        $("cachePill").textContent = "已保存到服务器与本地缓存";
        showMsg($("importStatus"), "ok", "当前字段映射已缓存，下次导入同类表格会自动恢复。");
      } catch (err) {
        showMsg($("importStatus"), "err", "保存映射到服务器失败（已保存到本机浏览器）：" + err.message);
      }
    });

    $("resetMapBtn").addEventListener("click", () => {
      if (!inspectedData) return;
      const headers = new Set(inspectedData.headers || []);
      const defaults = inspectedData.defaultColumns || {};
      const next = {};
      for (const group of FIELD_GROUPS) {
        for (const f of group.fields) {
          const defName = defaults[f.key] || "";
          next[f.key] = headers.has(defName) ? defName : (inspectedData.suggestedColumns?.[f.key] || "");
        }
      }
      currentColumnMap = next;
      saveLocalCachedMap(inspectedData.headerSignature, currentColumnMap);
      renderMapperUI();
      showMsg($("importStatus"), "info", "已恢复默认/自动匹配映射。");
    });

    $("clearMapBtn").addEventListener("click", () => {
      if (!inspectedData) return;
      const next = {};
      for (const group of FIELD_GROUPS) {
        for (const f of group.fields) {
          next[f.key] = "";
        }
      }
      currentColumnMap = next;
      renderMapperUI();
    });

    $("saveTokenBtn").addEventListener("click", () => {
      localStorage.setItem(TOKEN_STORAGE_KEY, tokenInput.value.trim());
      loadWorkItemTypes(true);
      loadStatus();
      if (selectedFile && !inspectedData) {
        inspectSelectedFile("");
      }
    });

    $("refreshBtn").addEventListener("click", () => {
      loadHealth();
      loadWorkItemTypes(true);
      loadStatus();
    });

    importBtn.addEventListener("click", async () => {
      if (!selectedFile) return;
      if (!currentColumnMap.title && !currentColumnMap.remarks && !currentColumnMap.screenshots) {
        showMsg($("importStatus"), "err", "请至少选择「BUG 标题」「备注 / 详细描述」或「问题截图」中的一列！");
        return;
      }

      importBtn.disabled = true;
      $("importStats").classList.add("hidden");
      $("importErrors").classList.add("hidden");
      showMsg($("importStatus"), "info", "正在按当前映射导入 " + selectedFile.name + "（含图片上传与关联连线，请稍候）...");

      try {
        if (inspectedData) {
          saveLocalCachedMap(inspectedData.headerSignature, currentColumnMap);
        }
        saveLocalCachedType(workItemTypeSelect.value);

        const params = new URLSearchParams();
        const sheet = sheetSelect.value || "";
        const docUrl = $("docUrlInput").value.trim();
        const chosenTypeId = workItemTypeSelect.value || "";
        if (sheet) params.set("sheet", sheet);
        if (docUrl) params.set("docUrl", docUrl);
        if ($("forceCheck").checked) params.set("force", "1");
        params.set("typeId", chosenTypeId);

        const overridePayload = {
          headerSignature: inspectedData?.headerSignature || "",
          columns: currentColumnMap,
          defaultTypeId: chosenTypeId,
        };
        const query = params.toString() ? "?" + params.toString() : "";
        const res = await fetch("/import/xlsx" + query, {
          method: "POST",
          headers: authHeaders({
            "Content-Type": "application/octet-stream",
            "X-Mapping-Override": utf8ToBase64(JSON.stringify(overridePayload)),
          }),
          body: selectedFile,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "HTTP " + res.status);
        }

        $("cachePill").classList.remove("hidden");
        $("cachePill").textContent = "已记住本次映射";
        showMsg($("importStatus"), "ok", "导入完成，本次字段映射已自动缓存！");
        const statsEl = $("importStats");
        statsEl.innerHTML = [
          { k: "解析总行数", v: data.total ?? 0, cls: "" },
          { k: "新建 Bug", v: data.created ?? 0, cls: "green" },
          { k: "更新 Bug", v: data.updated ?? 0, cls: "amber" },
          { k: "跳过未变更", v: data.skipped ?? 0, cls: "" },
          { k: "上传截图数", v: data.attachmentsUploaded ?? 0, cls: "green" },
          { k: "建立关联数", v: data.relationsCreated ?? 0, cls: "green" },
        ]
          .map((item) => '<div class="stat"><div class="k">' + item.k + '</div><div class="v ' + item.cls + '">' + item.v + "</div></div>")
          .join("");
        statsEl.classList.remove("hidden");

        if (Array.isArray(data.errors) && data.errors.length > 0) {
          const lines = data.errors.map((e) => (e.bugKey || "未知行") + ": " + e.error).join("\\n");
          showMsg($("importErrors"), "err", "部分行处理失败 (" + data.errors.length + " 条)：\\n" + lines);
        }
        loadStatus();
      } catch (err) {
        showMsg($("importStatus"), "err", "导入失败：" + err.message);
      } finally {
        importBtn.disabled = false;
      }
    });

    exportBtn.addEventListener("click", async () => {
      exportBtn.disabled = true;
      const statusEl = $("exportStatus");
      showMsg(statusEl, "info", "正在从 Plane 拉取最新 Bug 并生成 .xlsx...");
      try {
        const includeComments = $("includeCommentsCheck").checked ? "1" : "0";
        const res = await fetch("/export/xlsx?comments=" + includeComments, {
          method: "GET",
          headers: authHeaders(),
        });
        if (!res.ok) {
          let errMsg = "HTTP " + res.status;
          try {
            const j = await res.json();
            if (j.error) errMsg = j.error;
          } catch {}
          throw new Error(errMsg);
        }
        const blob = await res.blob();
        const count = res.headers.get("X-Export-Count") || "";
        const dateStr = new Date().toISOString().slice(0, 10);
        const filename = "plane-bugs-" + dateStr + ".xlsx";
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showMsg(statusEl, "ok", "导出成功" + (count ? "（共 " + count + " 条记录）" : "") + "，已开始下载 " + filename);
      } catch (err) {
        showMsg(statusEl, "err", "导出失败：" + err.message);
      } finally {
        exportBtn.disabled = false;
      }
    });

    async function loadHealth() {
      try {
        const res = await fetch("/health");
        const data = await res.json();
        const dot = $("healthDot");
        const text = $("healthText");
        if (data.planeConfigured) {
          dot.className = "dot ok";
          text.textContent = "Plane 已连接 · 服务正常";
        } else {
          dot.className = "dot warn";
          text.textContent = "待配置 .env（缺少 Plane API Key / Project ID）";
        }
      } catch {
        $("healthDot").className = "dot err";
        $("healthText").textContent = "无法连接服务";
      }
    }

    async function loadStatus() {
      const area = $("historyArea");
      try {
        const res = await fetch("/status", { headers: authHeaders() });
        if (res.status === 401) {
          area.textContent = "请先在上方输入 SYNC_ADMIN_TOKEN 后点击「保存并刷新状态」。";
          return;
        }
        const data = await res.json();
        const sum = data.summary || {};
        const events = sum.recentEvents || [];
        let html = '<div class="subtitle" style="margin-bottom:8px;">已映射 Bug：<strong>' + (sum.mappedRecords ?? 0) +
          '</strong> · 已同步截图：<strong>' + (sum.syncedAttachments ?? 0) +
          '</strong> · 已建关联：<strong>' + (sum.syncedRelations ?? 0) +
          '</strong> · 字段映射缓存：<strong>' + (sum.hasSavedMapping ? "已保存" : "默认") + "</strong></div>";

        if (events.length === 0) {
          html += '<div class="subtitle">暂无导入或同步记录。</div>';
        } else {
          html += '<table class="history"><thead><tr><th>时间</th><th>来源</th><th>详情</th></tr></thead><tbody>';
          for (const ev of events.slice(0, 10)) {
            const t = (ev.at || "").replace("T", " ").slice(0, 19);
            const src = ev.source || ev.direction || "-";
            const detail = ev.direction === "to_plane"
              ? "新建 " + (ev.created ?? 0) + " / 更新 " + (ev.updated ?? 0) + " / 跳过 " + (ev.skipped ?? 0) + " / 截图 " + (ev.attachmentsUploaded ?? 0) + " / 关联 " + (ev.relationsCreated ?? 0)
              : (ev.bugKey || "") + " → " + (ev.status || ev.event || "已回写");
            html += "<tr><td>" + t + "</td><td>" + escapeHtml(src) + "</td><td>" + escapeHtml(detail) + "</td></tr>";
          }
          html += "</tbody></table>";
        }
        area.innerHTML = html;
      } catch (err) {
        area.textContent = "读取状态失败：" + err.message;
      }
    }

    tokenInput.value = localStorage.getItem(TOKEN_STORAGE_KEY) || "";
    loadHealth();
    loadWorkItemTypes(false);
    loadStatus();
  </script>
</body>
</html>`;
}
