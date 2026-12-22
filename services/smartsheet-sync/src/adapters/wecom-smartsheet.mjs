function extractTextValue(val) {
  if (val === null || val === undefined) return "";
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return String(val).trim();
  }
  if (Array.isArray(val)) {
    return val
      .map((item) => {
        if (typeof item === "string" || typeof item === "number") return String(item).trim();
        if (!item || typeof item !== "object") return "";
        return String(item.text ?? item.name ?? item.title ?? item.value ?? item.id ?? "").trim();
      })
      .filter(Boolean)
      .join(", ");
  }
  if (typeof val === "object") {
    return String(val.text ?? val.name ?? val.title ?? val.value ?? "").trim();
  }
  return "";
}

function extractAttachments(val) {
  if (!val) return [];
  const list = Array.isArray(val) ? val : [val];
  const results = [];
  for (const item of list) {
    if (typeof item === "string" && /^https?:\/\//i.test(item)) {
      results.push({ url: item, filename: guessFilenameFromUrl(item) });
    } else if (item && typeof item === "object") {
      const url = item.image_url || item.file_url || item.url || item.download_url;
      if (url && /^https?:\/\//i.test(url)) {
        results.push({
          url,
          filename: item.name || item.title || guessFilenameFromUrl(url),
          mimeType: item.mime_type || item.content_type || "",
          externalId: item.id || item.file_id || item.media_id || "",
        });
      }
    }
  }
  return results;
}

function guessFilenameFromUrl(url) {
  try {
    const pathname = new URL(url).pathname;
    const base = pathname.split("/").filter(Boolean).pop();
    if (base && base.includes(".")) return base;
  } catch {
    // ignore
  }
  return "screenshot.png";
}

function formatDateValue(val) {
  if (!val) return "";
  if (typeof val === "number" || /^\d{10,13}$/.test(String(val).trim())) {
    const num = Number(val);
    const ms = num < 1e12 ? num * 1000 : num;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  const s = extractTextValue(val);
  const m = s.match(/(\d{4})[./-](\d{1,2})[./-](\d{1,2})/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  }
  return "";
}

export class WeComSmartSheetAdapter {
  constructor(config, { fetchImpl = globalThis.fetch } = {}) {
    this.config = config;
    this.wecom = config.adapter.wecom;
    this.fetch = fetchImpl;
    this.tokenCache = { token: "", expiresAt: 0 };
    this.schemaCache = { loadedAt: 0, sheetId: "", fieldsByTitle: new Map(), fieldsById: new Map() };
  }

  get name() {
    return "wecom";
  }

  isConfigured() {
    return Boolean(this.wecom.corpId && this.wecom.corpSecret && this.wecom.docId);
  }

  canPoll() {
    return this.isConfigured();
  }

  canWriteBack() {
    return this.isConfigured() || Boolean(this.wecom.fallbackWebhookUrl);
  }

  async getAccessToken() {
    if (this.tokenCache.token && Date.now() < this.tokenCache.expiresAt - 60_000) {
      return this.tokenCache.token;
    }
    const url = `${this.wecom.apiBaseUrl}/cgi-bin/gettoken?corpid=${encodeURIComponent(this.wecom.corpId)}&corpsecret=${encodeURIComponent(this.wecom.corpSecret)}`;
    const res = await this.fetch(url);
    const data = await res.json();
    if (!res.ok || data.errcode !== 0 || !data.access_token) {
      throw new Error(`WeCom gettoken failed: ${JSON.stringify(data)}`);
    }
    this.tokenCache = {
      token: data.access_token,
      expiresAt: Date.now() + Number(data.expires_in || 7200) * 1000,
    };
    return this.tokenCache.token;
  }

  async postWeCom(apiPath, body) {
    const token = await this.getAccessToken();
    const url = `${this.wecom.apiBaseUrl}${apiPath}?access_token=${encodeURIComponent(token)}`;
    const res = await this.fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok || (data.errcode !== undefined && data.errcode !== 0)) {
      throw new Error(`WeCom API ${apiPath} failed: ${JSON.stringify(data)}`);
    }
    return data;
  }

  async ensureSchema(force = false) {
    if (!force && this.schemaCache.loadedAt && Date.now() - this.schemaCache.loadedAt < 5 * 60_000) {
      return this.schemaCache;
    }

    let sheetId = this.wecom.sheetId;
    if (!sheetId) {
      const sheetRes = await this.postWeCom("/cgi-bin/wedoc/smartsheet/get_sheet", {
        docid: this.wecom.docId,
      });
      const list = sheetRes.sheet_list || [];
      const matched = this.wecom.sheetTitle
        ? list.find((s) => s.title === this.wecom.sheetTitle)
        : list[0];
      if (!matched?.sheet_id) {
        throw new Error(`No sheet found in WeCom SmartSheet docid=${this.wecom.docId}`);
      }
      sheetId = matched.sheet_id;
    }

    const fieldsRes = await this.postWeCom("/cgi-bin/wedoc/smartsheet/get_fields", {
      docid: this.wecom.docId,
      sheet_id: sheetId,
      limit: 1000,
    });

    const fieldsByTitle = new Map();
    const fieldsById = new Map();
    for (const field of fieldsRes.fields || []) {
      fieldsByTitle.set(field.field_title, field);
      fieldsById.set(field.field_id, field);
    }

    this.schemaCache = {
      loadedAt: Date.now(),
      sheetId,
      fieldsByTitle,
      fieldsById,
    };
    return this.schemaCache;
  }

  async pollRecords() {
    if (!this.isConfigured()) {
      return [];
    }
    const schema = await this.ensureSchema();
    const allRecords = [];
    let offset = 0;
    const limit = 500;

    while (true) {
      const res = await this.postWeCom("/cgi-bin/wedoc/smartsheet/get_records", {
        docid: this.wecom.docId,
        sheet_id: schema.sheetId,
        key_type: "CELL_VALUE_KEY_TYPE_FIELD_TITLE",
        offset,
        limit,
      });
      const records = res.records || [];
      for (const rec of records) {
        const normalized = this.normalizeRecord(rec);
        if (normalized) allRecords.push(normalized);
      }
      if (!res.has_more || records.length === 0) break;
      offset = res.next ?? offset + records.length;
    }

    return allRecords;
  }

  normalizeRecord(rec) {
    const cols = this.config.mapping.columns;
    const values = rec.values || rec.fields || rec;
    const get = (logicalKey) => {
      const colName = cols[logicalKey];
      if (!colName) return undefined;
      return values[colName] ?? values[logicalKey];
    };

    const bugKey = extractTextValue(get("bugKey"));
    const title = extractTextValue(get("title"));
    if (!bugKey && !title) return null;

    return {
      sheetRecordId: rec.record_id || rec.id || null,
      bugKey: bugKey || `ROW-${rec.record_id || "UNKNOWN"}`,
      title: title || bugKey,
      module: extractTextValue(get("module")),
      severity: extractTextValue(get("severity")),
      foundVersion: extractTextValue(get("foundVersion")),
      isLegacy: extractTextValue(get("isLegacy")),
      foundDate: formatDateValue(get("foundDate")),
      assignee: extractTextValue(get("assignee")),
      status: extractTextValue(get("status")),
      fixVersion: extractTextValue(get("fixVersion")),
      remarks: extractTextValue(get("remarks")),
      devFeedback: extractTextValue(get("devFeedback")),
      relatesTo: extractTextValue(get("relatesTo")),
      blocking: extractTextValue(get("blocking")),
      blockedBy: extractTextValue(get("blockedBy")),
      duplicate: extractTextValue(get("duplicate")),
      parent: extractTextValue(get("parent")),
      screenshots: extractAttachments(get("screenshots")),
      devScreenshots: extractAttachments(get("devScreenshots")),
      raw: values,
    };
  }

  parseWebhookPayload(payload) {
    if (!payload || typeof payload !== "object") return [];
    const list = Array.isArray(payload.records)
      ? payload.records
      : payload.record
        ? [payload.record]
        : Array.isArray(payload.data)
          ? payload.data
          : [payload.data || payload];
    return list.map((item) => this.normalizeRecord(item)).filter(Boolean);
  }

  encodeWeComFieldValue(field, value) {
    if (value === undefined || value === null) return undefined;
    const text = String(value);
    const type = field?.field_type || "";

    if (type === "FIELD_TYPE_SELECT" || type === "FIELD_TYPE_SINGLE_SELECT") {
      const options = field.property_select?.options || field.property_single_select?.options || [];
      const opt = options.find((o) => o.text === text || o.id === text);
      return opt ? [{ id: opt.id, text: opt.text }] : [{ text }];
    }
    if (type === "FIELD_TYPE_URL") {
      return [{ type: "url", text: "查看 Plane 工单", link: text }];
    }
    return [{ type: "text", text }];
  }

  async updateRecord(recordId, fieldsByLogicalKey) {
    if (this.isConfigured() && recordId) {
      const schema = await this.ensureSchema();
      const cols = this.config.mapping.columns;
      const values = {};

      for (const [logicalKey, val] of Object.entries(fieldsByLogicalKey)) {
        if (val === undefined || val === null || val === "") continue;
        const colTitle = cols[logicalKey];
        if (!colTitle) continue;
        const field = schema.fieldsByTitle.get(colTitle);
        if (!field) continue;
        values[colTitle] = this.encodeWeComFieldValue(field, val);
      }

      if (Object.keys(values).length === 0) {
        return { skipped: true, reason: "no_matching_columns" };
      }

      await this.postWeCom("/cgi-bin/wedoc/smartsheet/update_records", {
        docid: this.wecom.docId,
        sheet_id: schema.sheetId,
        key_type: "CELL_VALUE_KEY_TYPE_FIELD_TITLE",
        records: [{ record_id: recordId, values }],
      });
      return { updated: true, via: "wecom_api" };
    }

    if (this.wecom.fallbackWebhookUrl) {
      const res = await this.fetch(this.wecom.fallbackWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          record_id: recordId,
          fields: fieldsByLogicalKey,
        }),
      });
      if (!res.ok) {
        throw new Error(`WeCom fallback webhook failed (${res.status}): ${await res.text()}`);
      }
      return { updated: true, via: "wecom_webhook" };
    }

    return { skipped: true, reason: "wecom_not_configured" };
  }

  async downloadAttachment(att) {
    if (att.buffer) {
      return { buffer: att.buffer, filename: att.filename || "image.png", mimeType: att.mimeType || "image/png" };
    }
    if (!att.url) return null;
    const res = await this.fetch(att.url);
    if (!res.ok) {
      throw new Error(`Failed to download attachment ${att.url}: HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const mimeType = att.mimeType || res.headers.get("content-type")?.split(";")[0] || "image/png";
    return { buffer: buf, filename: att.filename || "screenshot.png", mimeType };
  }
}
