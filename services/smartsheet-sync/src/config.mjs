import fs from "node:fs";
import path from "node:path";

export const DEFAULT_MAPPING = {
  columns: {
    bugKey: "BUG编号",
    title: "BUG标题",
    workItemType: "工作项类型",
    module: "所属模块/系统",
    severity: "BUG等级",
    foundVersion: "发现版本",
    isLegacy: "是否上期遗留",
    foundDate: "发现日期",
    assignee: "负责人",
    status: "当前状态",
    fixVersion: "修复版本",
    remarks: "备注",
    screenshots: "截图",
    devScreenshots: "开发反馈截图",
    relatesTo: "关联BUG",
    blocking: "阻塞BUG",
    blockedBy: "被阻塞BUG",
    duplicate: "重复BUG",
    parent: "父BUG",
    planeUrl: "Plane链接",
    devFeedback: "开发反馈",
  },
  priorityMap: {
    严重: "urgent",
    高: "high",
    一般: "medium",
    中: "medium",
    轻微: "low",
    低: "low",
    建议: "low",
  },
  reversePriorityMap: {
    urgent: "严重",
    high: "严重",
    medium: "一般",
    low: "轻微",
    none: "一般",
  },
  stateMap: {
    待修复: "Todo",
    未开始: "Backlog",
    修复中: "In Progress",
    进行中: "In Progress",
    待验证: "In Review",
    已修复: "Done",
    已关闭: "Done",
    不予修复: "Cancelled",
    已取消: "Cancelled",
  },
  reverseStateMap: {
    Backlog: "待修复",
    Todo: "待修复",
    "In Progress": "修复中",
    "In Review": "待验证",
    Done: "已修复",
    Cancelled: "不予修复",
  },
  assigneeMap: {},
  relations: {
    parseMentionsInRemarks: true,
    bugKeyPattern: "BUG-\\d+",
  },
};

function parseJsonSafe(raw, fallback = {}) {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function parseBool(value, defaultValue = false) {
  if (value === undefined || value === null || value === "") return defaultValue;
  const normalized = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return defaultValue;
}

function parseIntSafe(value, defaultValue) {
  const n = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(n) && n >= 0 ? n : defaultValue;
}

function deepMergeMapping(base, override) {
  if (!override || typeof override !== "object") return structuredClone(base);
  return {
    columns: { ...base.columns, ...(override.columns || {}) },
    priorityMap: { ...base.priorityMap, ...(override.priorityMap || {}) },
    reversePriorityMap: { ...base.reversePriorityMap, ...(override.reversePriorityMap || {}) },
    stateMap: { ...base.stateMap, ...(override.stateMap || {}) },
    reverseStateMap: { ...base.reverseStateMap, ...(override.reverseStateMap || {}) },
    assigneeMap: { ...base.assigneeMap, ...(override.assigneeMap || {}) },
    relations: { ...base.relations, ...(override.relations || {}) },
  };
}

export function loadConfig(env = process.env) {
  let fileMapping = {};
  const mappingFile = env.SYNC_MAPPING_FILE || "";
  if (mappingFile && fs.existsSync(mappingFile)) {
    try {
      fileMapping = JSON.parse(fs.readFileSync(mappingFile, "utf8"));
    } catch (err) {
      console.warn(`[config] Failed to read SYNC_MAPPING_FILE (${mappingFile}): ${err.message}`);
    }
  }

  let mapping = deepMergeMapping(DEFAULT_MAPPING, fileMapping);

  if (env.SYNC_COLUMN_MAP_JSON) {
    mapping.columns = { ...mapping.columns, ...parseJsonSafe(env.SYNC_COLUMN_MAP_JSON) };
  }
  if (env.SYNC_STATE_MAP_JSON) {
    mapping.stateMap = { ...mapping.stateMap, ...parseJsonSafe(env.SYNC_STATE_MAP_JSON) };
  }
  if (env.SYNC_REVERSE_STATE_MAP_JSON) {
    mapping.reverseStateMap = {
      ...mapping.reverseStateMap,
      ...parseJsonSafe(env.SYNC_REVERSE_STATE_MAP_JSON),
    };
  }
  if (env.SYNC_PRIORITY_MAP_JSON) {
    mapping.priorityMap = { ...mapping.priorityMap, ...parseJsonSafe(env.SYNC_PRIORITY_MAP_JSON) };
  }
  if (env.SYNC_ASSIGNEE_MAP_JSON) {
    mapping.assigneeMap = { ...mapping.assigneeMap, ...parseJsonSafe(env.SYNC_ASSIGNEE_MAP_JSON) };
  }

  const adapterType = (env.SMARTSHEET_ADAPTER || "wecom").trim().toLowerCase();

  return {
    port: parseIntSafe(env.PORT, 8080),
    stateFile: env.SYNC_STATE_FILE || path.resolve(process.cwd(), "data", "sync-state.json"),
    externalSource: env.SYNC_EXTERNAL_SOURCE || "tencent_smartsheet",
    sourceDocUrl: (env.SYNC_SOURCE_DOC_URL || "").trim(),
    syncDirection: (env.SYNC_DIRECTION || "bidirectional").trim().toLowerCase(), // bidirectional | to_plane | to_sheet
    pollIntervalSeconds: parseIntSafe(env.SYNC_POLL_INTERVAL_SECONDS, 60),
    echoSuppressionSeconds: parseIntSafe(env.SYNC_ECHO_SUPPRESSION_SECONDS, 15),
    prefixBugKeyInTitle: parseBool(env.SYNC_PREFIX_BUG_KEY_IN_TITLE, true),
    defaultWorkItemType: (env.SYNC_DEFAULT_WORK_ITEM_TYPE || "").trim(),
    syncModuleAs: (env.SYNC_MODULE_AS || "both").trim().toLowerCase(), // module | label | both | none
    syncCommentsToSheet: parseBool(env.SYNC_COMMENTS_TO_SHEET, true),
    adminToken: (env.SYNC_ADMIN_TOKEN || "").trim(),
    inboundWebhookSecret: (env.SMARTSHEET_WEBHOOK_SECRET || "").trim(),

    plane: {
      apiBaseUrl: (env.PLANE_API_BASE_URL || "http://api:8000").replace(/\/+$/, ""),
      uploadBaseUrl: (env.PLANE_UPLOAD_BASE_URL || "").replace(/\/+$/, ""),
      webUrl: (env.PLANE_WEB_URL || env.WEB_URL || "").replace(/\/+$/, ""),
      apiKey: (env.PLANE_API_KEY || "").trim(),
      workspaceSlug: (env.PLANE_WORKSPACE_SLUG || "").trim(),
      projectId: (env.PLANE_PROJECT_ID || "").trim(),
      webhookSecret: (env.PLANE_WEBHOOK_SECRET || "").trim(),
    },

    adapter: {
      type: adapterType, // wecom | tencent-webhook
      wecom: {
        apiBaseUrl: (env.WECOM_API_BASE_URL || "https://qyapi.weixin.qq.com").replace(/\/+$/, ""),
        corpId: (env.WECOM_CORP_ID || "").trim(),
        corpSecret: (env.WECOM_CORP_SECRET || "").trim(),
        docId: (env.WECOM_DOC_ID || "").trim(),
        sheetId: (env.WECOM_SHEET_ID || "").trim(),
        sheetTitle: (env.WECOM_SHEET_TITLE || "").trim(),
        fallbackWebhookUrl: (env.WECOM_SMARTSHEET_WEBHOOK_URL || "").trim(),
      },
      tencentWebhook: {
        outboundUrl: (env.TENCENT_SMARTSHEET_WEBHOOK_URL || "").trim(),
        outboundFormat: (env.TENCENT_SMARTSHEET_WEBHOOK_FORMAT || "smartsheet").trim().toLowerCase(), // smartsheet | generic
        outboundHeaders: parseJsonSafe(env.TENCENT_SMARTSHEET_WEBHOOK_HEADERS_JSON, {}),
        fieldIdMap: parseJsonSafe(env.TENCENT_SMARTSHEET_FIELD_ID_MAP_JSON, {}),
      },
    },

    mapping,
  };
}

export function isPlaneConfigured(config) {
  return Boolean(config.plane.apiKey && config.plane.workspaceSlug && config.plane.projectId);
}
