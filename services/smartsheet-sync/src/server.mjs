import crypto from "node:crypto";
import http from "node:http";
import { pathToFileURL } from "node:url";

import { createSmartSheetAdapter } from "./adapters/index.mjs";
import { isPlaneConfigured, loadConfig } from "./config.mjs";
import { PlaneClient, verifyPlaneSignature } from "./plane-client.mjs";
import { hashObject, StateStore } from "./state-store.mjs";
import { SyncEngine } from "./sync-engine.mjs";
import { renderWebUiHtml } from "./web-ui.mjs";
import { exportPlaneBugsToXlsx } from "./xlsx-exporter.mjs";
import { inspectXlsxStructure, parseXlsxBugRecords } from "./xlsx-importer.mjs";

const DEFAULT_MAX_UPLOAD_MB = 300;

const FIELD_ALIAS_HINTS = {
  bugKey: ["BUG编号", "Bug编号", "编号", "序号", "ID", "工单号"],
  title: ["BUG标题", "Bug标题", "标题", "问题标题", "名称", "摘要"],
  workItemType: ["工作项类型", "事项类型", "问题类型", "Work Item Type"],
  module: ["所属模块/系统", "所属模块", "模块", "系统", "功能模块", "分类"],
  severity: ["BUG等级", "Bug等级", "问题权重", "严重程度", "优先级", "等级", "级别", "权重"],
  foundVersion: ["发现版本", "版本", "提出版本", "版本号"],
  isLegacy: ["是否上期遗留", "上期遗留", "遗留", "历史遗留"],
  foundDate: ["发现日期", "提出日期", "创建日期", "日期", "发现时间"],
  assignee: ["负责人", "处理人", "指派给", "开发", "经办人", "责任人"],
  status: ["当前状态", "修改状态", "状态", "解决状态", "修复状态", "进度"],
  fixVersion: ["修复版本", "解决版本", "目标版本"],
  remarks: ["详细描述", "备注", "问题描述", "描述", "说明", "复现步骤", "详情"],
  devFeedback: ["开发反馈", "处理反馈", "回复", "评论", "修复说明"],
  screenshots: ["截图", "问题截图", "BUG截图", "图片", "附件"],
  devScreenshots: ["开发反馈截图", "反馈截图", "修复截图", "验证截图"],
  relatesTo: ["关联BUG", "关联Bug", "关联问题", "相关BUG"],
  blocking: ["阻塞BUG", "阻塞Bug", "阻塞"],
  blockedBy: ["被阻塞BUG", "被阻塞Bug", "前置BUG"],
  duplicate: ["重复BUG", "重复Bug", "重复"],
  parent: ["父BUG", "父Bug", "父级", "主BUG"],
};

function computeSuggestedColumns(headers, defaultColumns, savedColumns = null) {
  const headerSet = new Set(headers);
  const lowerMap = new Map(headers.map((h) => [h.toLowerCase(), h]));
  const result = {};

  for (const key of Object.keys(defaultColumns)) {
    if (key === "planeUrl") continue;

    // 1. Saved mapping has top priority (explicit "" means user chose "skip")
    if (savedColumns && Object.prototype.hasOwnProperty.call(savedColumns, key)) {
      const savedVal = savedColumns[key];
      if (savedVal === "") {
        result[key] = "";
        continue;
      }
      if (savedVal && headerSet.has(savedVal)) {
        result[key] = savedVal;
        continue;
      }
    }

    // 2. Default configured column name
    const defVal = defaultColumns[key];
    if (defVal && headerSet.has(defVal)) {
      result[key] = defVal;
      continue;
    }

    // 3. Alias / fuzzy match
    const aliases = FIELD_ALIAS_HINTS[key] || [];
    let matched = "";
    for (const alias of aliases) {
      if (headerSet.has(alias)) {
        matched = alias;
        break;
      }
      const lowerHit = lowerMap.get(alias.toLowerCase());
      if (lowerHit) {
        matched = lowerHit;
        break;
      }
    }
    if (!matched) {
      for (const alias of aliases) {
        const partial = headers.find((h) => h.toLowerCase().includes(alias.toLowerCase()));
        if (partial) {
          matched = partial;
          break;
        }
      }
    }
    result[key] = matched;
  }

  return result;
}

function decodeMappingOverrideHeader(req) {
  const raw = req.headers["x-mapping-override"];
  if (!raw) return null;
  try {
    const jsonText = Buffer.from(String(raw).trim(), "base64").toString("utf8");
    const parsed = JSON.parse(jsonText);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function readRawBody(req, maxBytes = DEFAULT_MAX_UPLOAD_MB * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error("Payload too large"), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function verifySecret(provided, expected) {
  if (!expected) return true;
  if (!provided) return false;
  const a = Buffer.from(String(provided).trim(), "utf8");
  const b = Buffer.from(String(expected).trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getBearerOrHeaderToken(req, headerName) {
  const direct = req.headers[headerName.toLowerCase()];
  if (direct) return String(direct);
  const auth = req.headers.authorization || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return "";
}

export function createApp({ config = loadConfig(), fetchImpl = globalThis.fetch } = {}) {
  const stateStore = new StateStore(config.stateFile);
  const planeClient = new PlaneClient(config.plane, { fetchImpl });
  const adapter = createSmartSheetAdapter(config, { fetchImpl });
  const engine = new SyncEngine({ config, planeClient, adapter, stateStore });

  const maxUploadBytes =
    Math.max(10, Number.parseInt(process.env.SYNC_MAX_UPLOAD_MB || String(DEFAULT_MAX_UPLOAD_MB), 10) || DEFAULT_MAX_UPLOAD_MB) *
    1024 *
    1024;

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";

    try {
      if (req.method === "GET" && pathname === "/") {
        const html = renderWebUiHtml(config);
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Length": Buffer.byteLength(html),
        });
        res.end(html);
        return;
      }

      if (req.method === "GET" && pathname === "/health") {
        return sendJson(res, 200, {
          ok: true,
          service: "plane-smartsheet-sync",
          planeConfigured: isPlaneConfigured(config),
          adapter: adapter.name,
          adapterConfigured: adapter.isConfigured(),
          canPoll: adapter.canPoll(),
          canWriteBack: adapter.canWriteBack(),
          syncDirection: config.syncDirection,
          pollIntervalSeconds: config.pollIntervalSeconds,
        });
      }

      if (req.method === "GET" && pathname === "/status") {
        const token = getBearerOrHeaderToken(req, "x-sync-token") || url.searchParams.get("token") || "";
        if (!verifySecret(token, config.adminToken)) {
          return sendJson(res, 401, { error: "Unauthorized" });
        }
        return sendJson(res, 200, {
          planeConfigured: isPlaneConfigured(config),
          adapter: adapter.name,
          adapterConfigured: adapter.isConfigured(),
          syncDirection: config.syncDirection,
          pollIntervalSeconds: config.pollIntervalSeconds,
          summary: stateStore.getSummary(),
        });
      }

      if (req.method === "POST" && pathname === "/webhooks/plane") {
        const rawBody = await readRawBody(req, 5 * 1024 * 1024);
        const signature = req.headers["x-plane-signature"];
        if (!verifyPlaneSignature(rawBody, signature, config.plane.webhookSecret)) {
          return sendJson(res, 401, { error: "Invalid X-Plane-Signature" });
        }
        if (!isPlaneConfigured(config)) {
          return sendJson(res, 200, { skipped: true, reason: "plane_not_configured" });
        }
        const payload = rawBody.length ? JSON.parse(rawBody.toString("utf8")) : {};
        const result = await engine.handlePlaneWebhook(payload);
        return sendJson(res, 200, result);
      }

      if (req.method === "POST" && pathname === "/webhooks/smartsheet") {
        const token = getBearerOrHeaderToken(req, "x-webhook-secret") || url.searchParams.get("secret") || "";
        if (!verifySecret(token, config.inboundWebhookSecret)) {
          return sendJson(res, 401, { error: "Invalid webhook secret" });
        }
        if (!isPlaneConfigured(config)) {
          return sendJson(res, 503, { error: "Plane API credentials are not configured yet" });
        }
        const rawBody = await readRawBody(req, 10 * 1024 * 1024);
        const payload = rawBody.length ? JSON.parse(rawBody.toString("utf8")) : {};
        const records = adapter.parseWebhookPayload(payload);
        if (records.length === 0) {
          return sendJson(res, 200, { skipped: true, reason: "no_valid_records_in_payload" });
        }
        const result = await engine.syncRecordsToPlane(records, { sourceLabel: "webhook:smartsheet" });
        return sendJson(res, 200, result);
      }

      if (req.method === "POST" && pathname === "/sync/trigger") {
        const token = getBearerOrHeaderToken(req, "x-sync-token") || url.searchParams.get("token") || "";
        if (!verifySecret(token, config.adminToken)) {
          return sendJson(res, 401, { error: "Unauthorized" });
        }
        if (!isPlaneConfigured(config)) {
          return sendJson(res, 503, { error: "Plane API credentials are not configured yet" });
        }
        const result = await engine.runPollSync();
        return sendJson(res, 200, result);
      }

      if (req.method === "GET" && pathname === "/work-item-types") {
        const token = getBearerOrHeaderToken(req, "x-sync-token") || url.searchParams.get("token") || "";
        if (!verifySecret(token, config.adminToken)) {
          return sendJson(res, 401, { error: "Unauthorized" });
        }
        if (!isPlaneConfigured(config)) {
          return sendJson(res, 200, {
            planeConfigured: false,
            isIssueTypeEnabled: false,
            types: [],
            savedDefaultTypeId: null,
            configuredDefaultTypeId: null,
          });
        }
        const forceRefresh = url.searchParams.get("refresh") === "1" || url.searchParams.get("refresh") === "true";
        const { isIssueTypeEnabled, types } = await planeClient.listWorkItemTypes(forceRefresh);
        const activeTypes = types.filter((t) => t && t.is_active !== false);
        const saved = stateStore.getSavedMapping("");
        const configuredMatch = config.defaultWorkItemType
          ? planeClient.findWorkItemType(config.defaultWorkItemType)
          : null;
        return sendJson(res, 200, {
          planeConfigured: true,
          isIssueTypeEnabled,
          types: activeTypes,
          savedDefaultTypeId: saved?.defaultTypeId ?? null,
          configuredDefaultTypeId: configuredMatch?.id || null,
        });
      }

      if (req.method === "GET" && pathname === "/mapping") {
        const token = getBearerOrHeaderToken(req, "x-sync-token") || url.searchParams.get("token") || "";
        if (!verifySecret(token, config.adminToken)) {
          return sendJson(res, 401, { error: "Unauthorized" });
        }
        const signature = url.searchParams.get("signature") || "";
        return sendJson(res, 200, {
          defaultColumns: config.mapping.columns,
          savedMapping: stateStore.getSavedMapping(signature),
        });
      }

      if (req.method === "PUT" && pathname === "/mapping") {
        const token = getBearerOrHeaderToken(req, "x-sync-token") || url.searchParams.get("token") || "";
        if (!verifySecret(token, config.adminToken)) {
          return sendJson(res, 401, { error: "Unauthorized" });
        }
        const rawBody = await readRawBody(req, 1024 * 1024);
        const body = rawBody.length ? JSON.parse(rawBody.toString("utf8")) : {};
        const mappingPayload = {};
        if (body.columns && typeof body.columns === "object") {
          mappingPayload.columns = body.columns;
        }
        if (Object.prototype.hasOwnProperty.call(body, "defaultTypeId")) {
          mappingPayload.defaultTypeId = body.defaultTypeId;
        }
        const saved = stateStore.saveMapping(
          mappingPayload,
          typeof body.headerSignature === "string" ? body.headerSignature : "",
        );
        return sendJson(res, 200, { ok: true, savedMapping: saved });
      }

      if (req.method === "POST" && pathname === "/inspect/xlsx") {
        const token = getBearerOrHeaderToken(req, "x-sync-token") || url.searchParams.get("token") || "";
        if (!verifySecret(token, config.adminToken)) {
          return sendJson(res, 401, { error: "Unauthorized" });
        }
        const rawBody = await readRawBody(req, maxUploadBytes);
        if (!rawBody.length) {
          return sendJson(res, 400, { error: "Empty request body. Send raw .xlsx binary." });
        }
        const sheetName = url.searchParams.get("sheet") || "";
        const structure = inspectXlsxStructure(rawBody, { sheetName });
        const headerSignature = hashObject(structure.headers);
        const exactSaved = stateStore.state.savedMappingBySignature?.[headerSignature] || null;
        const fallbackSaved = stateStore.getSavedMapping("");
        const chosenSaved = exactSaved || fallbackSaved;
        const suggestedColumns = computeSuggestedColumns(
          structure.headers,
          config.mapping.columns,
          chosenSaved?.columns || null,
        );
        return sendJson(res, 200, {
          ...structure,
          headerSignature,
          restoredFromCache: Boolean(chosenSaved),
          restoredExact: Boolean(exactSaved),
          cachedUpdatedAt: chosenSaved?.updatedAt || null,
          savedDefaultTypeId: chosenSaved?.defaultTypeId ?? null,
          suggestedColumns,
          defaultColumns: config.mapping.columns,
        });
      }

      if (req.method === "POST" && pathname === "/import/xlsx") {
        const token = getBearerOrHeaderToken(req, "x-sync-token") || url.searchParams.get("token") || "";
        if (!verifySecret(token, config.adminToken)) {
          return sendJson(res, 401, { error: "Unauthorized" });
        }
        if (!isPlaneConfigured(config)) {
          return sendJson(res, 503, { error: "Plane API credentials are not configured yet" });
        }
        const rawBody = await readRawBody(req, maxUploadBytes);
        if (!rawBody.length) {
          return sendJson(res, 400, { error: "Empty request body. Send raw .xlsx binary." });
        }
        const sheetName = url.searchParams.get("sheet") || "";
        const docUrl = url.searchParams.get("docUrl") || "";
        const force = url.searchParams.get("force") === "1" || url.searchParams.get("force") === "true";
        const hasQueryTypeId = url.searchParams.has("typeId");
        const queryTypeId = url.searchParams.get("typeId") || "";

        const override = decodeMappingOverrideHeader(req);
        const saved = stateStore.getSavedMapping(
          typeof override?.headerSignature === "string" ? override.headerSignature : "",
        );

        let effectiveMapping = config.mapping;
        let effectiveDefaultTypeId = undefined;

        if (hasQueryTypeId) {
          effectiveDefaultTypeId = queryTypeId.trim();
        } else if (override && Object.prototype.hasOwnProperty.call(override, "defaultTypeId")) {
          effectiveDefaultTypeId = override.defaultTypeId === null ? "" : String(override.defaultTypeId || "").trim();
        } else if (saved && saved.defaultTypeId !== null && saved.defaultTypeId !== undefined) {
          effectiveDefaultTypeId = String(saved.defaultTypeId).trim();
        }

        if (override?.columns && typeof override.columns === "object") {
          effectiveMapping = {
            ...config.mapping,
            columns: { ...config.mapping.columns, ...override.columns },
          };
          const toSave = { columns: override.columns };
          if (effectiveDefaultTypeId !== undefined) {
            toSave.defaultTypeId = effectiveDefaultTypeId;
          }
          stateStore.saveMapping(
            toSave,
            typeof override.headerSignature === "string" ? override.headerSignature : "",
          );
        } else {
          if (saved?.columns && Object.keys(saved.columns).length > 0) {
            effectiveMapping = {
              ...config.mapping,
              columns: { ...config.mapping.columns, ...saved.columns },
            };
          }
          if (hasQueryTypeId) {
            stateStore.saveMapping({ defaultTypeId: effectiveDefaultTypeId }, "");
          }
        }

        const records = parseXlsxBugRecords(rawBody, effectiveMapping, { sheetName });
        const result = await engine.syncRecordsToPlane(records, {
          sourceLabel: "import:xlsx",
          force,
          sourceDocUrlOverride: docUrl,
          defaultTypeId: effectiveDefaultTypeId,
        });
        return sendJson(res, 200, result);
      }

      if (req.method === "GET" && pathname === "/export/xlsx") {
        const token = getBearerOrHeaderToken(req, "x-sync-token") || url.searchParams.get("token") || "";
        if (!verifySecret(token, config.adminToken)) {
          return sendJson(res, 401, { error: "Unauthorized" });
        }
        if (!isPlaneConfigured(config)) {
          return sendJson(res, 503, { error: "Plane API credentials are not configured yet" });
        }
        const includeComments = url.searchParams.get("comments") !== "0" && url.searchParams.get("comments") !== "false";
        const { count, buffer } = await exportPlaneBugsToXlsx({ planeClient, config, includeComments });
        const dateStr = new Date().toISOString().slice(0, 10);
        res.writeHead(200, {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="plane-bugs-${dateStr}.xlsx"`,
          "Content-Length": buffer.length,
          "X-Export-Count": String(count),
        });
        res.end(buffer);
        return;
      }

      return sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      const code = err.statusCode || 500;
      console.error(`[smartsheet-sync] ${req.method} ${pathname} error:`, err);
      return sendJson(res, code, { error: err.message });
    }
  });

  let pollTimer = null;

  function startPolling() {
    if (!config.pollIntervalSeconds || config.pollIntervalSeconds <= 0) return;
    if (!adapter.canPoll() || !isPlaneConfigured(config)) {
      console.log(
        `[smartsheet-sync] Background polling idle (planeConfigured=${isPlaneConfigured(config)}, adapter=${adapter.name}, canPoll=${adapter.canPoll()})`,
      );
      return;
    }

    const run = async () => {
      try {
        const res = await engine.runPollSync();
        console.log("[smartsheet-sync] Poll sync result:", JSON.stringify(res));
      } catch (err) {
        console.error("[smartsheet-sync] Poll sync failed:", err.message);
      }
    };

    // Delay first poll slightly so Plane API finishes booting on stack start
    setTimeout(run, 5000).unref();
    pollTimer = setInterval(run, config.pollIntervalSeconds * 1000);
    pollTimer.unref();
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  return { server, config, stateStore, planeClient, adapter, engine, startPolling, stopPolling };
}

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) {
  const app = createApp();
  app.server.listen(app.config.port, "0.0.0.0", () => {
    console.log(
      `[smartsheet-sync] Listening on :${app.config.port} (adapter=${app.adapter.name}, direction=${app.config.syncDirection})`,
    );
    app.startPolling();
  });

  const shutdown = () => {
    app.stopPolling();
    app.server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
