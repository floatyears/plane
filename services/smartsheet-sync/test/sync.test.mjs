import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import zlib from "node:zlib";

import { loadConfig } from "../src/config.mjs";
import { createApp } from "../src/server.mjs";
import { parseXlsxBugRecords } from "../src/xlsx-importer.mjs";

function makeJsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function buildMinimalZip(filesMap) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const [rawName, rawContent] of Object.entries(filesMap)) {
    const nameBuf = Buffer.from(rawName, "utf8");
    const contentBuf = Buffer.isBuffer(rawContent) ? rawContent : Buffer.from(rawContent, "utf8");
    const compressed = zlib.deflateRawSync(contentBuf);

    // CRC32
    let crc = 0xffffffff;
    for (const byte of contentBuf) {
      crc ^= byte;
      for (let j = 0; j < 8; j += 1) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    crc = (crc ^ 0xffffffff) >>> 0;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(contentBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(contentBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(filesMap).length, 8);
  eocd.writeUInt16LE(Object.keys(filesMap).length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function createMockPlaneAndExternalFetch({ wecomRecords = [] } = {}) {
  const state = {
    issues: new Map(),
    issueSeq: 100,
    labels: [{ id: "lbl-existing", name: "BUG" }],
    modules: [],
    workItemTypes: [
      { id: "type-req", name: "需求", is_epic: false, is_default: true, is_active: true, level: 0 },
      { id: "type-bug", name: "Bug", is_epic: false, is_default: false, is_active: true, level: 0 },
      { id: "type-task", name: "任务", is_epic: false, is_default: false, is_active: true, level: 0 },
      { id: "type-epic", name: "史诗", is_epic: true, is_default: false, is_active: true, level: 1 },
    ],
    moduleIssues: [],
    comments: [],
    links: [],
    relations: [],
    attachments: [],
    uploadedBinaries: [],
    wecomUpdates: [],
    tencentWebhookCalls: [],
  };

  const fetchImpl = async (urlStr, init = {}) => {
    const url = new URL(String(urlStr));
    const method = (init.method || "GET").toUpperCase();

    // Mock image download
    if (url.hostname === "cdn.example.test") {
      return new Response(Buffer.from("PNG_FAKE_IMAGE_BYTES_" + url.pathname), {
        status: 200,
        headers: { "Content-Type": "image/png" },
      });
    }

    // Mock MinIO presigned upload
    if (url.hostname === "plane-minio.test") {
      state.uploadedBinaries.push({ url: urlStr, method });
      return new Response(null, { status: 204 });
    }

    // Mock Tencent SmartSheet outgoing webhook
    if (url.hostname === "docs.qq.com") {
      const body = JSON.parse(String(init.body || "{}"));
      state.tencentWebhookCalls.push({ url: urlStr, body, headers: init.headers });
      return makeJsonResponse({ errcode: 0, errmsg: "ok" });
    }

    // Mock WeCom SmartSheet API
    if (url.hostname === "qyapi.weixin.qq.com") {
      if (url.pathname === "/cgi-bin/gettoken") {
        return makeJsonResponse({ errcode: 0, access_token: "wecom-token-123", expires_in: 7200 });
      }
      if (url.pathname === "/cgi-bin/wedoc/smartsheet/get_sheet") {
        return makeJsonResponse({ errcode: 0, sheet_list: [{ sheet_id: "sh_1", title: "剑与轮回项目管理表" }] });
      }
      if (url.pathname === "/cgi-bin/wedoc/smartsheet/get_fields") {
        return makeJsonResponse({
          errcode: 0,
          fields: [
            { field_id: "f_bug", field_title: "BUG编号", field_type: "FIELD_TYPE_TEXT" },
            {
              field_id: "f_status",
              field_title: "当前状态",
              field_type: "FIELD_TYPE_SELECT",
              property_select: {
                options: [
                  { id: "opt_todo", text: "待修复" },
                  { id: "opt_done", text: "已修复" },
                ],
              },
            },
            { field_id: "f_sev", field_title: "BUG等级", field_type: "FIELD_TYPE_TEXT" },
            { field_id: "f_fb", field_title: "开发反馈", field_type: "FIELD_TYPE_TEXT" },
            { field_id: "f_url", field_title: "Plane链接", field_type: "FIELD_TYPE_URL" },
          ],
        });
      }
      if (url.pathname === "/cgi-bin/wedoc/smartsheet/get_records") {
        return makeJsonResponse({ errcode: 0, total: wecomRecords.length, has_more: false, records: wecomRecords });
      }
      if (url.pathname === "/cgi-bin/wedoc/smartsheet/update_records") {
        const body = JSON.parse(String(init.body || "{}"));
        state.wecomUpdates.push(body);
        return makeJsonResponse({ errcode: 0, errmsg: "ok" });
      }
    }

    // Mock Plane API
    if (url.hostname === "plane-api.test") {
      const p = url.pathname;
      const base = "/api/v1/workspaces/game/projects/proj-1";

      if (method === "GET" && p === `${base}/`) {
        return makeJsonResponse({ id: "proj-1", identifier: "JYLH", name: "剑与轮回" });
      }
      if (method === "GET" && p === `${base}/states/`) {
        return makeJsonResponse({
          results: [
            { id: "st-todo", name: "Todo", group: "unstarted" },
            { id: "st-prog", name: "In Progress", group: "started" },
            { id: "st-done", name: "Done", group: "completed" },
          ],
        });
      }
      if (method === "GET" && p === `${base}/labels/`) {
        return makeJsonResponse({ results: state.labels });
      }
      if (method === "POST" && p === `${base}/labels/`) {
        const body = JSON.parse(String(init.body));
        const created = { id: `lbl-${state.labels.length + 1}`, ...body };
        state.labels.push(created);
        return makeJsonResponse(created, 201);
      }
      if (method === "GET" && p === `${base}/modules/`) {
        return makeJsonResponse({ results: state.modules });
      }
      if (method === "POST" && p === `${base}/modules/`) {
        const body = JSON.parse(String(init.body));
        const created = { id: `mod-${state.modules.length + 1}`, ...body };
        state.modules.push(created);
        return makeJsonResponse(created, 201);
      }
      if (method === "POST" && p.startsWith(`${base}/modules/`) && p.endsWith("/module-issues/")) {
        const body = JSON.parse(String(init.body));
        state.moduleIssues.push({ path: p, issues: body.issues });
        return makeJsonResponse({ ok: true }, 201);
      }
      if (method === "GET" && p === `${base}/members/`) {
        return makeJsonResponse([
          { member: { id: "usr-lv", display_name: "吕鸣涛", email: "lv@example.com" } },
        ]);
      }
      if (method === "GET" && p === `${base}/work-item-types/`) {
        return makeJsonResponse({
          is_issue_type_enabled: true,
          results: state.workItemTypes,
        });
      }
      if (method === "GET" && p === `${base}/work-items/`) {
        const items = [...state.issues.values()].map((i) => ({
          ...i,
          state:
            i.state === "st-done"
              ? { id: "st-done", name: "Done" }
              : i.state === "st-prog"
                ? { id: "st-prog", name: "In Progress" }
                : { id: "st-todo", name: "Todo" },
        }));
        return makeJsonResponse({ results: items, next_page_results: false, next_cursor: "" });
      }
      if (method === "POST" && p === `${base}/work-items/`) {
        const body = JSON.parse(String(init.body));
        for (const existing of state.issues.values()) {
          if (body.external_id && existing.external_id === body.external_id) {
            return makeJsonResponse({ error: "exists", id: existing.id }, 409);
          }
        }
        state.issueSeq += 1;
        const issue = {
          id: `iss-${state.issueSeq}`,
          sequence_id: state.issueSeq,
          ...body,
        };
        state.issues.set(issue.id, issue);
        return makeJsonResponse(issue, 201);
      }
      const issueMatch = p.match(/^\/api\/v1\/workspaces\/game\/projects\/proj-1\/work-items\/([^/]+)\/$/);
      if (method === "PATCH" && issueMatch) {
        const id = issueMatch[1];
        const body = JSON.parse(String(init.body));
        const updated = { ...(state.issues.get(id) || { id }), ...body };
        state.issues.set(id, updated);
        return makeJsonResponse(updated, 200);
      }
      const commentMatch = p.match(/^\/api\/v1\/workspaces\/game\/projects\/proj-1\/work-items\/([^/]+)\/comments\/$/);
      if (method === "GET" && commentMatch) {
        const list = state.comments.filter((c) => c.issue === commentMatch[1]);
        return makeJsonResponse({ results: list });
      }
      if (method === "POST" && commentMatch) {
        const body = JSON.parse(String(init.body));
        const created = { id: `cmt-${state.comments.length + 1}`, issue: commentMatch[1], ...body };
        state.comments.push(created);
        return makeJsonResponse(created, 201);
      }
      const linkMatch = p.match(/^\/api\/v1\/workspaces\/game\/projects\/proj-1\/work-items\/([^/]+)\/links\/$/);
      if (method === "POST" && linkMatch) {
        const body = JSON.parse(String(init.body));
        state.links.push({ issue: linkMatch[1], ...body });
        return makeJsonResponse({ id: `lnk-${state.links.length}`, ...body }, 201);
      }
      const relMatch = p.match(/^\/api\/v1\/workspaces\/game\/projects\/proj-1\/work-items\/([^/]+)\/relations\/$/);
      if (method === "POST" && relMatch) {
        const body = JSON.parse(String(init.body));
        state.relations.push({ issue: relMatch[1], ...body });
        return makeJsonResponse([], 201);
      }
      const attMatch = p.match(/^\/api\/v1\/workspaces\/game\/projects\/proj-1\/work-items\/([^/]+)\/attachments\/$/);
      if (method === "POST" && attMatch) {
        const body = JSON.parse(String(init.body));
        const assetId = `asset-${state.attachments.length + 1}`;
        state.attachments.push({ issue: attMatch[1], assetId, ...body, confirmed: false });
        return makeJsonResponse({
          asset_id: assetId,
          upload_data: { url: "http://plane-minio.test/uploads", fields: { key: `${assetId}-${body.name}` } },
        });
      }
      const attConfirmMatch = p.match(
        /^\/api\/v1\/workspaces\/game\/projects\/proj-1\/work-items\/([^/]+)\/attachments\/([^/]+)\/$/,
      );
      if (method === "PATCH" && attConfirmMatch) {
        const att = state.attachments.find((a) => a.assetId === attConfirmMatch[2]);
        if (att) att.confirmed = true;
        return new Response(null, { status: 204 });
      }
    }

    return makeJsonResponse({ error: `Unmocked request: ${method} ${urlStr}` }, 404);
  };

  return { fetchImpl, state };
}

async function startTestServer(app) {
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  const addr = app.server.address();
  return `http://127.0.0.1:${addr.port}`;
}

test("WeCom SmartSheet bidirectional sync: forward poll, attachments, bug relations, idempotency, and Plane reverse webhook", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "plane-sync-wecom-"));
  const stateFile = path.join(tmpDir, "state.json");

  const wecomRecords = [
    {
      record_id: "rec_1",
      values: {
        BUG编号: [{ text: "BUG-1001" }],
        BUG标题: [{ text: "测试18级剧情正常，点击UI异常" }],
        "所属模块/系统": [{ text: "UI相关" }],
        BUG等级: [{ text: "严重" }],
        发现版本: [{ text: "v1.2" }],
        负责人: [{ text: "吕鸣涛" }],
        当前状态: [{ text: "已修复" }],
        备注: [{ text: "连续点击UI6次触发隐藏\n开发反馈：已通过状态锁修复" }],
        截图: [{ image_url: "https://cdn.example.test/bug1001_a.png", name: "bug1001_a.png" }],
        开发反馈截图: [{ image_url: "https://cdn.example.test/bug1001_dev.png", name: "bug1001_dev.png" }],
      },
    },
    {
      record_id: "rec_2",
      values: {
        BUG编号: [{ text: "BUG-1002" }],
        BUG标题: [{ text: "进阶UI 显示异常" }],
        "所属模块/系统": [{ text: "UI相关" }],
        BUG等级: [{ text: "轻微" }],
        负责人: [{ text: "吕鸣涛" }],
        当前状态: [{ text: "待修复" }],
        备注: [{ text: "疑似同 BUG-1001 导致的界面问题" }],
        关联BUG: [{ text: "BUG-1001" }],
        父BUG: [{ text: "BUG-1001" }],
      },
    },
  ];

  const { fetchImpl, state } = createMockPlaneAndExternalFetch({ wecomRecords });
  const config = loadConfig({
    SYNC_STATE_FILE: stateFile,
    SYNC_SOURCE_DOC_URL: "https://docs.qq.com/sheet/DRHhXZFVjSGxWVGVa",
    SYNC_ECHO_SUPPRESSION_SECONDS: "10",
    SYNC_ADMIN_TOKEN: "admin-secret",
    SMARTSHEET_ADAPTER: "wecom",
    PLANE_API_BASE_URL: "http://plane-api.test",
    PLANE_WEB_URL: "http://192.168.0.115:8081",
    PLANE_API_KEY: "test-api-key",
    PLANE_WORKSPACE_SLUG: "game",
    PLANE_PROJECT_ID: "proj-1",
    PLANE_WEBHOOK_SECRET: "wh-secret-123",
    WECOM_CORP_ID: "ww123",
    WECOM_CORP_SECRET: "sec123",
    WECOM_DOC_ID: "doc123",
  });

  const app = createApp({ config, fetchImpl });
  const baseUrl = await startTestServer(app);

  try {
    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/health`);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.planeConfigured, true);
    assert.equal(health.adapterConfigured, true);

    // 2. First poll sync
    const syncRes = await fetch(`${baseUrl}/sync/trigger`, {
      method: "POST",
      headers: { "X-Sync-Token": "admin-secret" },
    });
    const syncBody = await syncRes.json();
    assert.equal(syncRes.status, 200);
    assert.deepEqual(syncBody.errors, []);
    assert.equal(syncBody.created, 2);
    assert.equal(syncBody.attachmentsUploaded, 2);
    assert.equal(syncBody.relationsCreated, 3); // parent + relates_to + duplicate from remarks

    // Verify work items, module, comment, link, attachments, relations
    const issue1 = [...state.issues.values()].find((i) => i.external_id === "BUG-1001");
    const issue2 = [...state.issues.values()].find((i) => i.external_id === "BUG-1002");
    assert.ok(issue1 && issue2);
    assert.equal(issue1.priority, "urgent");
    assert.equal(issue1.state, "st-done");
    assert.deepEqual(issue1.assignees, ["usr-lv"]);
    assert.equal(issue2.parent, issue1.id);
    assert.equal(state.comments.length, 1);
    assert.match(state.comments[0].comment_html, /已通过状态锁修复/);
    assert.equal(state.links.length, 2);
    assert.equal(state.attachments.filter((a) => a.confirmed).length, 2);
    assert.doesNotMatch(issue1.description_html, /问题截图|开发反馈截图|<img/i);
    assert.equal(state.relations.some((r) => r.issue === issue2.id && r.relation_type === "relates_to"), true);
    assert.equal(state.relations.some((r) => r.issue === issue2.id && r.relation_type === "duplicate"), true);

    // 3. Second poll sync is idempotent
    const secondRes = await fetch(`${baseUrl}/sync/trigger`, {
      method: "POST",
      headers: { "X-Sync-Token": "admin-secret" },
    });
    const secondBody = await secondRes.json();
    assert.equal(secondBody.created, 0);
    assert.equal(secondBody.updated, 0);
    assert.equal(secondBody.skipped, 2);
    assert.equal(secondBody.attachmentsUploaded, 0);
    assert.equal(secondBody.relationsCreated, 0);

    // 4. Plane webhook with invalid signature is rejected
    const badSigRes = await fetch(`${baseUrl}/webhooks/plane`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Plane-Signature": "bad" },
      body: JSON.stringify({ event: "issue" }),
    });
    assert.equal(badSigRes.status, 401);

    // 5. Plane webhook within echo window is suppressed
    const planePayload = {
      event: "issue",
      action: "update",
      data: {
        id: issue2.id,
        sequence_id: issue2.sequence_id,
        project: "proj-1",
        external_id: "BUG-1002",
        name: issue2.name,
        priority: "high",
        state: "st-done",
        assignees: [{ display_name: "吕鸣涛" }],
      },
    };
    const rawPlaneBody = JSON.stringify(planePayload);
    const validSig = crypto.createHmac("sha256", "wh-secret-123").update(rawPlaneBody).digest("hex");

    const echoRes = await fetch(`${baseUrl}/webhooks/plane`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Plane-Signature": validSig },
      body: rawPlaneBody,
    });
    const echoBody = await echoRes.json();
    assert.equal(echoBody.skipped, true);
    assert.equal(echoBody.reason, "echo_suppressed");

    // 6. Simulate echo window elapsed -> Plane webhook writes back to WeCom SmartSheet
    app.stateStore.state.recordsByBugKey["BUG-1002"].lastSyncedAt = Date.now() - 60_000;
    const revRes = await fetch(`${baseUrl}/webhooks/plane`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Plane-Signature": validSig },
      body: rawPlaneBody,
    });
    const revBody = await revRes.json();
    assert.equal(revBody.synced, true);
    assert.equal(state.wecomUpdates.length, 1);
    assert.equal(state.wecomUpdates[0].records[0].record_id, "rec_2");
    assert.deepEqual(state.wecomUpdates[0].records[0].values["当前状态"], [{ id: "opt_done", text: "已修复" }]);
    assert.match(state.wecomUpdates[0].records[0].values["Plane链接"][0].link, /JYLH-102/);

    // 7. Plane comment webhook writes devFeedback back to WeCom SmartSheet
    const commentPayload = {
      event: "issue_comment",
      action: "create",
      data: {
        id: "cmt-dev-1",
        project: "proj-1",
        issue: issue2.id,
        comment_html: "<p>已定位为锚点偏移，已提交热更</p>",
      },
    };
    const rawCmt = JSON.stringify(commentPayload);
    const cmtSig = crypto.createHmac("sha256", "wh-secret-123").update(rawCmt).digest("hex");
    const cmtRes = await fetch(`${baseUrl}/webhooks/plane`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Plane-Signature": cmtSig },
      body: rawCmt,
    });
    const cmtBody = await cmtRes.json();
    assert.equal(cmtBody.synced, true);
    assert.equal(state.wecomUpdates.length, 2);
    assert.equal(
      state.wecomUpdates[1].records[0].values["开发反馈"][0].text,
      "已定位为锚点偏移，已提交热更",
    );
  } finally {
    app.server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Tencent Webhook adapter: inbound /webhooks/smartsheet and outbound SmartSheet write-back", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "plane-sync-tencent-"));
  const stateFile = path.join(tmpDir, "state.json");
  const { fetchImpl, state } = createMockPlaneAndExternalFetch();

  const config = loadConfig({
    SYNC_STATE_FILE: stateFile,
    SYNC_ECHO_SUPPRESSION_SECONDS: "0",
    SMARTSHEET_ADAPTER: "tencent-webhook",
    SMARTSHEET_WEBHOOK_SECRET: "inbound-sec",
    TENCENT_SMARTSHEET_WEBHOOK_URL: "https://docs.qq.com/dop-api/opendoc/webhook-test",
    TENCENT_SMARTSHEET_WEBHOOK_FORMAT: "smartsheet",
    PLANE_API_BASE_URL: "http://plane-api.test",
    PLANE_WEB_URL: "http://192.168.0.115:8081",
    PLANE_API_KEY: "test-api-key",
    PLANE_WORKSPACE_SLUG: "game",
    PLANE_PROJECT_ID: "proj-1",
  });

  const app = createApp({ config, fetchImpl });
  const baseUrl = await startTestServer(app);

  try {
    // Inbound from HiFlow / Tencent Docs SmartSheet
    const inRes = await fetch(`${baseUrl}/webhooks/smartsheet`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Secret": "inbound-sec",
      },
      body: JSON.stringify({
        record: {
          record_id: "tx_rec_99",
          values: {
            BUG编号: "BUG-2001",
            BUG标题: "背包界面卡死",
            BUG等级: "严重",
            当前状态: "待修复",
          },
        },
      }),
    });
    const inBody = await inRes.json();
    assert.equal(inRes.status, 200);
    assert.equal(inBody.created, 1);

    const createdIssue = [...state.issues.values()][0];

    // Outbound write-back on Plane status change
    const outRes = await fetch(`${baseUrl}/webhooks/plane`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: "issue",
        action: "update",
        data: {
          id: createdIssue.id,
          sequence_id: createdIssue.sequence_id,
          project: "proj-1",
          external_id: "BUG-2001",
          priority: "urgent",
          state: "st-done",
        },
      }),
    });
    const outBody = await outRes.json();
    assert.equal(outBody.synced, true);
    assert.equal(state.tencentWebhookCalls.length, 1);
    assert.equal(state.tencentWebhookCalls[0].body.update_records[0].record_id, "tx_rec_99");
    assert.equal(state.tencentWebhookCalls[0].body.update_records[0].values["当前状态"], "已修复");
  } finally {
    app.server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("XLSX importer parses both Tencent Docs DISPIMG cell images and floating drawing images", async () => {
  const xlsxBuf = buildMinimalZip({
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8"?>
      <workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <sheets><sheet name="BugList" sheetId="1" r:id="rId1"/></sheets>
      </workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships>
        <Relationship Id="rId1" Target="worksheets/sheet1.xml"/>
      </Relationships>`,
    "xl/sharedStrings.xml": `<?xml version="1.0" encoding="UTF-8"?>
      <sst>
        <si><t>BUG编号</t></si>
        <si><t>BUG标题</t></si>
        <si><t>BUG等级</t></si>
        <si><t>截图</t></si>
        <si><t>开发反馈截图</t></si>
        <si><t>BUG-3001</t></si>
        <si><t>主城贴图闪烁</t></si>
        <si><t>严重</t></si>
      </sst>`,
    "xl/worksheets/sheet1.xml": `<?xml version="1.0" encoding="UTF-8"?>
      <worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <sheetData>
          <row r="1">
            <c r="A1" t="s"><v>0</v></c>
            <c r="B1" t="s"><v>1</v></c>
            <c r="C1" t="s"><v>2</v></c>
            <c r="D1" t="s"><v>3</v></c>
            <c r="E1" t="s"><v>4</v></c>
          </row>
          <row r="2">
            <c r="A2" t="s"><v>5</v></c>
            <c r="B2" t="s"><v>6</v></c>
            <c r="C2" t="s"><v>7</v></c>
            <c r="D2"><f>DISPIMG("ID_CELL_IMG_1",1)</f><v>=DISPIMG("ID_CELL_IMG_1",1)</v></c>
          </row>
        </sheetData>
        <drawing r:id="rIdDrawing1"/>
      </worksheet>`,
    "xl/worksheets/_rels/sheet1.xml.rels": `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships>
        <Relationship Id="rIdDrawing1" Target="../drawings/drawing1.xml"/>
      </Relationships>`,
    "xl/cellimages.xml": `<?xml version="1.0" encoding="UTF-8"?>
      <etc:cellImages xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"
                      xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                      xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <etc:cellImage>
          <xdr:pic>
            <xdr:nvPicPr><xdr:cNvPr id="1" name="ID_CELL_IMG_1"/></xdr:nvPicPr>
            <xdr:blipFill><a:blip r:embed="rIdCell1"/></xdr:blipFill>
          </xdr:pic>
        </etc:cellImage>
      </etc:cellImages>`,
    "xl/_rels/cellimages.xml.rels": `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships>
        <Relationship Id="rIdCell1" Target="media/cell1.png"/>
      </Relationships>`,
    "xl/drawings/drawing1.xml": `<?xml version="1.0" encoding="UTF-8"?>
      <xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"
                xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <xdr:twoCellAnchor>
          <xdr:from><xdr:col>4</xdr:col><xdr:row>1</xdr:row></xdr:from>
          <xdr:pic><xdr:blipFill><a:blip r:embed="rIdFloat1"/></xdr:blipFill></xdr:pic>
        </xdr:twoCellAnchor>
      </xdr:wsDr>`,
    "xl/drawings/_rels/drawing1.xml.rels": `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships>
        <Relationship Id="rIdFloat1" Target="../media/float1.jpg"/>
      </Relationships>`,
    "xl/media/cell1.png": Buffer.from("CELL_PNG_BYTES"),
    "xl/media/float1.jpg": Buffer.from("FLOAT_JPG_BYTES"),
  });

  const config = loadConfig({});
  const records = parseXlsxBugRecords(xlsxBuf, config.mapping);
  assert.equal(records.length, 1);
  assert.equal(records[0].bugKey, "BUG-3001");
  assert.equal(records[0].title, "主城贴图闪烁");
  assert.equal(records[0].screenshots.length, 1);
  assert.equal(records[0].screenshots[0].filename, "cell1.png");
  assert.equal(records[0].screenshots[0].buffer.toString("utf8"), "CELL_PNG_BYTES");
  assert.equal(records[0].devScreenshots.length, 1);
  assert.equal(records[0].devScreenshots[0].filename, "float1.jpg");
  assert.equal(records[0].devScreenshots[0].buffer.toString("utf8"), "FLOAT_JPG_BYTES");

  // Also test POST /import/xlsx HTTP endpoint end-to-end
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "plane-sync-xlsx-"));
  const { fetchImpl, state } = createMockPlaneAndExternalFetch();
  const appConfig = loadConfig({
    SYNC_STATE_FILE: path.join(tmpDir, "state.json"),
    SYNC_ADMIN_TOKEN: "xlsx-token",
    PLANE_API_BASE_URL: "http://plane-api.test",
    PLANE_API_KEY: "test-api-key",
    PLANE_WORKSPACE_SLUG: "game",
    PLANE_PROJECT_ID: "proj-1",
  });
  const app = createApp({ config: appConfig, fetchImpl });
  const baseUrl = await startTestServer(app);
  try {
    const res = await fetch(`${baseUrl}/import/xlsx`, {
      method: "POST",
      headers: {
        "X-Sync-Token": "xlsx-token",
        "Content-Type": "application/octet-stream",
      },
      body: xlsxBuf,
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(body.errors, []);
    assert.equal(body.created, 1);
    assert.equal(body.attachmentsUploaded, 2);
    assert.equal(state.attachments.filter((a) => a.confirmed).length, 2);
  } finally {
    app.server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Web UI (GET /) and Plane-to-XLSX export (GET /export/xlsx) round-trip", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "plane-sync-webui-"));
  const { fetchImpl, state } = createMockPlaneAndExternalFetch();

  state.issues.set("iss-901", {
    id: "iss-901",
    sequence_id: 42,
    external_id: "BUG-9001",
    name: "[BUG-9001] 组队副本掉线",
    description_html: "<p>切图时偶发断开连接</p>",
    priority: "urgent",
    state: "st-done",
    start_date: "2026-12-20",
    assignees: ["usr-lv"],
    labels: [{ id: "lbl-mod", name: "组队系统" }, { id: "lbl-ver", name: "发现:v1.5" }],
  });
  state.comments.push({
    id: "cmt-901",
    issue: "iss-901",
    comment_html: "<p>已修复心跳超时问题</p>",
  });

  const config = loadConfig({
    SYNC_STATE_FILE: path.join(tmpDir, "state.json"),
    SYNC_ADMIN_TOKEN: "ui-token-99",
    PLANE_API_BASE_URL: "http://plane-api.test",
    PLANE_WEB_URL: "http://192.168.0.115:8081",
    PLANE_API_KEY: "test-api-key",
    PLANE_WORKSPACE_SLUG: "game",
    PLANE_PROJECT_ID: "proj-1",
  });
  const app = createApp({ config, fetchImpl });
  const baseUrl = await startTestServer(app);

  try {
    // 1. Web UI HTML served at GET /
    const uiRes = await fetch(`${baseUrl}/`);
    assert.equal(uiRes.status, 200);
    assert.match(uiRes.headers.get("content-type") || "", /text\/html/);
    const html = await uiRes.text();
    assert.match(html, /Plane BUG Excel 导入 \/ 导出工具/);
    assert.match(html, /\/import\/xlsx/);
    assert.match(html, /\/export\/xlsx/);

    // 2. Export requires token
    const unauthRes = await fetch(`${baseUrl}/export/xlsx`);
    assert.equal(unauthRes.status, 401);

    // 3. Export produces valid .xlsx and round-trips through parseXlsxBugRecords
    const expRes = await fetch(`${baseUrl}/export/xlsx?comments=1`, {
      headers: { "X-Sync-Token": "ui-token-99" },
    });
    assert.equal(expRes.status, 200);
    assert.equal(expRes.headers.get("x-export-count"), "1");
    assert.match(expRes.headers.get("content-type") || "", /spreadsheetml\.sheet/);

    const xlsxBuf = Buffer.from(await expRes.arrayBuffer());
    const parsed = parseXlsxBugRecords(xlsxBuf, config.mapping);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].bugKey, "BUG-9001");
    assert.equal(parsed[0].title, "组队副本掉线");
    assert.equal(parsed[0].module, "组队系统");
    assert.equal(parsed[0].severity, "严重");
    assert.equal(parsed[0].foundVersion, "v1.5");
    assert.equal(parsed[0].foundDate, "2026-12-20");
    assert.equal(parsed[0].assignee, "吕鸣涛");
    assert.equal(parsed[0].status, "已修复");
    assert.equal(parsed[0].devFeedback, "已修复心跳超时问题");
    assert.match(parsed[0].raw["Plane链接"], /JYLH-42/);
  } finally {
    app.server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Inspect XLSX headers, custom X-Mapping-Override import, and server mapping cache restoration", async () => {
  const customXlsx = buildMinimalZip({
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8"?>
      <workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <sheets><sheet name="自定义缺陷表" sheetId="1" r:id="rId1"/></sheets>
      </workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": `<?xml version="1.0" encoding="UTF-8"?>
      <worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <sheetData>
          <row r="1">
            <c r="A1" t="inlineStr"><is><t>单号</t></is></c>
            <c r="B1" t="inlineStr"><is><t>问题摘要</t></is></c>
            <c r="C1" t="inlineStr"><is><t>紧急度</t></is></c>
            <c r="D1" t="inlineStr"><is><t>进度</t></is></c>
            <c r="E1" t="inlineStr"><is><t>现场图</t></is></c>
          </row>
          <row r="2">
            <c r="A2" t="inlineStr"><is><t>BUG-5001</t></is></c>
            <c r="B2" t="inlineStr"><is><t>登录按钮无响应</t></is></c>
            <c r="C2" t="inlineStr"><is><t>严重</t></is></c>
            <c r="D2" t="inlineStr"><is><t>待修复</t></is></c>
            <c r="E2"><f>DISPIMG("ID_CUSTOM_1",1)</f></c>
          </row>
        </sheetData>
      </worksheet>`,
    "xl/cellimages.xml": `<?xml version="1.0" encoding="UTF-8"?>
      <etc:cellImages xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"
                      xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                      xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <etc:cellImage>
          <xdr:pic>
            <xdr:nvPicPr><xdr:cNvPr id="1" name="ID_CUSTOM_1"/></xdr:nvPicPr>
            <xdr:blipFill><a:blip r:embed="rIdC1"/></xdr:blipFill>
          </xdr:pic>
        </etc:cellImage>
      </etc:cellImages>`,
    "xl/_rels/cellimages.xml.rels": `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships><Relationship Id="rIdC1" Target="media/c1.png"/></Relationships>`,
    "xl/media/c1.png": Buffer.from("CUSTOM_IMG_BYTES"),
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "plane-sync-map-"));
  const { fetchImpl, state } = createMockPlaneAndExternalFetch();
  const config = loadConfig({
    SYNC_STATE_FILE: path.join(tmpDir, "state.json"),
    SYNC_ADMIN_TOKEN: "map-token",
    PLANE_API_BASE_URL: "http://plane-api.test",
    PLANE_API_KEY: "test-api-key",
    PLANE_WORKSPACE_SLUG: "game",
    PLANE_PROJECT_ID: "proj-1",
  });
  const app = createApp({ config, fetchImpl });
  const baseUrl = await startTestServer(app);

  try {
    // 1. Inspect returns sheets, headers, samples, and detected image count
    const inspectRes = await fetch(`${baseUrl}/inspect/xlsx`, {
      method: "POST",
      headers: { "X-Sync-Token": "map-token", "Content-Type": "application/octet-stream" },
      body: customXlsx,
    });
    const inspectBody = await inspectRes.json();
    assert.equal(inspectRes.status, 200);
    assert.deepEqual(inspectBody.sheets, ["自定义缺陷表"]);
    assert.deepEqual(inspectBody.headers, ["单号", "问题摘要", "紧急度", "进度", "现场图"]);
    assert.equal(inspectBody.restoredFromCache, false);
    const imgCol = inspectBody.columns.find((c) => c.header === "现场图");
    assert.equal(imgCol.imageCount, 1);

    // 2. Import with custom visual mapping override (and explicit empty skip for remarks)
    const customColumns = {
      bugKey: "单号",
      title: "问题摘要",
      severity: "紧急度",
      status: "进度",
      screenshots: "现场图",
      remarks: "",
    };
    const overrideHeader = Buffer.from(
      JSON.stringify({ headerSignature: inspectBody.headerSignature, columns: customColumns }),
      "utf8",
    ).toString("base64");

    const impRes = await fetch(`${baseUrl}/import/xlsx`, {
      method: "POST",
      headers: {
        "X-Sync-Token": "map-token",
        "Content-Type": "application/octet-stream",
        "X-Mapping-Override": overrideHeader,
      },
      body: customXlsx,
    });
    const impBody = await impRes.json();
    assert.equal(impRes.status, 200);
    assert.deepEqual(impBody.errors, []);
    assert.equal(impBody.created, 1);
    assert.equal(impBody.attachmentsUploaded, 1);

    const created = [...state.issues.values()][0];
    assert.equal(created.external_id, "BUG-5001");
    assert.equal(created.name, "[BUG-5001] 登录按钮无响应");
    assert.equal(created.priority, "urgent");

    // 3. Re-inspect restores exact cached mapping automatically
    const inspectRes2 = await fetch(`${baseUrl}/inspect/xlsx`, {
      method: "POST",
      headers: { "X-Sync-Token": "map-token", "Content-Type": "application/octet-stream" },
      body: customXlsx,
    });
    const inspectBody2 = await inspectRes2.json();
    assert.equal(inspectBody2.restoredFromCache, true);
    assert.equal(inspectBody2.restoredExact, true);
    assert.equal(inspectBody2.suggestedColumns.bugKey, "单号");
    assert.equal(inspectBody2.suggestedColumns.title, "问题摘要");
    assert.equal(inspectBody2.suggestedColumns.screenshots, "现场图");
    assert.equal(inspectBody2.suggestedColumns.remarks, "");
  } finally {
    app.server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("PlaneClient automatically retries HTTP 429 RATE_LIMIT_EXCEEDED and resolves MinIO upload URL", async () => {
  const { PlaneClient } = await import("../src/plane-client.mjs");
  let calls = 0;
  const client = new PlaneClient(
    {
      apiBaseUrl: "http://api:8000",
      uploadBaseUrl: "http://plane-minio:9000",
      apiKey: "k",
      workspaceSlug: "tf",
      projectId: "p1",
    },
    {
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) {
          return makeJsonResponse(
            { error_code: 5900, error_message: "RATE_LIMIT_EXCEEDED" },
            429,
            { "Retry-After": "0.01" },
          );
        }
        return makeJsonResponse({ ok: true }, 200);
      },
    },
  );

  const res = await client.request("GET", "/api/v1/test");
  assert.equal(calls, 2);
  assert.equal(res.data.ok, true);
  assert.equal(client.resolveUploadUrl("http://api:8000/uploads"), "http://plane-minio:9000/uploads");
  assert.equal(client.resolveUploadUrl("/uploads"), "http://plane-minio:9000/uploads");
});

test("XLSX importer skips empty placeholder rows without description or images and maps star ratings", async () => {
  const xlsxBuf = buildMinimalZip({
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8"?>
      <workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <sheets><sheet name="BUG" sheetId="1" r:id="rId1"/></sheets>
      </workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": `<?xml version="1.0" encoding="UTF-8"?>
      <worksheet>
        <sheetData>
          <row r="1">
            <c r="A1" t="inlineStr"><is><t>BUG编号</t></is></c>
            <c r="B1" t="inlineStr"><is><t>BUG等级</t></is></c>
            <c r="C1" t="inlineStr"><is><t>备注</t></is></c>
          </row>
          <row r="2">
            <c r="A2" t="inlineStr"><is><t>105</t></is></c>
            <c r="B2" t="inlineStr"><is><t>★★★☆☆</t></is></c>
            <c r="C2" t="inlineStr"><is><t>文字显示不全</t></is></c>
          </row>
          <row r="3">
            <c r="A3" t="inlineStr"><is><t>106</t></is></c>
            <c r="B3" t="inlineStr"><is><t>☆☆☆☆☆</t></is></c>
          </row>
          <row r="4">
            <c r="A4" t="inlineStr"><is><t>107</t></is></c>
            <c r="B4" t="inlineStr"><is><t>☆☆☆☆☆</t></is></c>
          </row>
        </sheetData>
      </worksheet>`,
  });

  const config = loadConfig({});
  const records = parseXlsxBugRecords(xlsxBuf, config.mapping);
  assert.equal(records.length, 1);
  assert.equal(records[0].bugKey, "105");
  assert.equal(records[0].title, "文字显示不全");

  // Also verify: even if user maps BOTH bugKey and title to the same "BUG编号" column,
  // empty rows 106/107 are still skipped and row 105 derives its title from remarks!
  const sameColMapping = {
    ...config.mapping,
    columns: { ...config.mapping.columns, bugKey: "BUG编号", title: "BUG编号" },
  };
  const sameColRecords = parseXlsxBugRecords(xlsxBuf, sameColMapping);
  assert.equal(sameColRecords.length, 1);
  assert.equal(sameColRecords[0].bugKey, "105");
  assert.equal(sameColRecords[0].title, "文字显示不全");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "plane-sync-stars-"));
  const { fetchImpl, state } = createMockPlaneAndExternalFetch();
  const appConfig = loadConfig({
    SYNC_STATE_FILE: path.join(tmpDir, "state.json"),
    SYNC_ADMIN_TOKEN: "t",
    PLANE_API_BASE_URL: "http://plane-api.test",
    PLANE_API_KEY: "test-api-key",
    PLANE_WORKSPACE_SLUG: "game",
    PLANE_PROJECT_ID: "proj-1",
  });
  const app = createApp({ config: appConfig, fetchImpl });
  const baseUrl = await startTestServer(app);
  try {
    const res = await fetch(`${baseUrl}/import/xlsx`, {
      method: "POST",
      headers: { "X-Sync-Token": "t", "Content-Type": "application/octet-stream" },
      body: xlsxBuf,
    });
    const body = await res.json();
    assert.equal(body.total, 1);
    assert.equal(body.created, 1);
    const created = [...state.issues.values()][0];
    assert.equal(created.priority, "medium");
    assert.equal(created.name, "[105] 文字显示不全");
  } finally {
    app.server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Work item type selection: /work-item-types endpoint, default typeId import, per-row override, re-import update, and export", async () => {
  const xlsxBuf = buildMinimalZip({
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8"?>
      <workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <sheets><sheet name="列表" sheetId="1" r:id="rId1"/></sheets>
      </workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": `<?xml version="1.0" encoding="UTF-8"?>
      <worksheet>
        <sheetData>
          <row r="1">
            <c r="A1" t="inlineStr"><is><t>BUG编号</t></is></c>
            <c r="B1" t="inlineStr"><is><t>BUG标题</t></is></c>
            <c r="C1" t="inlineStr"><is><t>工作项类型</t></is></c>
          </row>
          <row r="2">
            <c r="A2" t="inlineStr"><is><t>BUG-7001</t></is></c>
            <c r="B2" t="inlineStr"><is><t>技能冷却显示错误</t></is></c>
          </row>
          <row r="3">
            <c r="A3" t="inlineStr"><is><t>BUG-7002</t></is></c>
            <c r="B3" t="inlineStr"><is><t>新增背包一键整理</t></is></c>
            <c r="C3" t="inlineStr"><is><t>需求</t></is></c>
          </row>
        </sheetData>
      </worksheet>`,
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "plane-sync-types-"));
  const { fetchImpl, state } = createMockPlaneAndExternalFetch();
  const appConfig = loadConfig({
    SYNC_STATE_FILE: path.join(tmpDir, "state.json"),
    SYNC_ADMIN_TOKEN: "type-tok",
    PLANE_API_BASE_URL: "http://plane-api.test",
    PLANE_API_KEY: "test-api-key",
    PLANE_WORKSPACE_SLUG: "game",
    PLANE_PROJECT_ID: "proj-1",
  });
  const app = createApp({ config: appConfig, fetchImpl });
  const baseUrl = await startTestServer(app);

  try {
    // 1. GET /work-item-types returns project work item types from Plane
    const typesRes = await fetch(`${baseUrl}/work-item-types`, {
      headers: { "X-Sync-Token": "type-tok" },
    });
    assert.equal(typesRes.status, 200);
    const typesBody = await typesRes.json();
    assert.equal(typesBody.isIssueTypeEnabled, true);
    assert.equal(typesBody.types.length, 4);
    assert.equal(typesBody.types.some((t) => t.id === "type-bug" && t.name === "Bug"), true);

    // 2. Import with default type = Bug; row 1 gets Bug, row 2 overrides to 需求
    const imp1 = await fetch(`${baseUrl}/import/xlsx?typeId=type-bug`, {
      method: "POST",
      headers: {
        "X-Sync-Token": "type-tok",
        "Content-Type": "application/octet-stream",
      },
      body: xlsxBuf,
    });
    const imp1Body = await imp1.json();
    assert.equal(imp1.status, 200);
    assert.deepEqual(imp1Body.errors, []);
    assert.equal(imp1Body.created, 2);

    const bug7001 = [...state.issues.values()].find((i) => i.external_id === "BUG-7001");
    const bug7002 = [...state.issues.values()].find((i) => i.external_id === "BUG-7002");
    assert.equal(bug7001.type_id, "type-bug");
    assert.equal(bug7002.type_id, "type-req");

    // 3. Re-importing same file after changing selected default type to 任务 updates row 1 without force=1
    const imp2 = await fetch(`${baseUrl}/import/xlsx?typeId=type-task`, {
      method: "POST",
      headers: {
        "X-Sync-Token": "type-tok",
        "Content-Type": "application/octet-stream",
      },
      body: xlsxBuf,
    });
    const imp2Body = await imp2.json();
    assert.equal(imp2.status, 200);
    assert.equal(imp2Body.updated, 1);
    assert.equal(imp2Body.skipped, 1);
    assert.equal(state.issues.get(bug7001.id).type_id, "type-task");
    assert.equal(state.issues.get(bug7002.id).type_id, "type-req");

    // 4. Saved default type is restored on inspect & /work-item-types
    const inspectRes = await fetch(`${baseUrl}/inspect/xlsx`, {
      method: "POST",
      headers: { "X-Sync-Token": "type-tok", "Content-Type": "application/octet-stream" },
      body: xlsxBuf,
    });
    const inspectBody = await inspectRes.json();
    assert.equal(inspectBody.savedDefaultTypeId, "type-task");

    // 5. Export includes 工作项类型 column with resolved type names
    const expRes = await fetch(`${baseUrl}/export/xlsx?comments=0`, {
      headers: { "X-Sync-Token": "type-tok" },
    });
    assert.equal(expRes.status, 200);
    const expParsed = parseXlsxBugRecords(Buffer.from(await expRes.arrayBuffer()), appConfig.mapping);
    const exp7001 = expParsed.find((r) => r.bugKey === "BUG-7001");
    const exp7002 = expParsed.find((r) => r.bugKey === "BUG-7002");
    assert.equal(exp7001.workItemType, "任务");
    assert.equal(exp7002.workItemType, "需求");
  } finally {
    app.server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
