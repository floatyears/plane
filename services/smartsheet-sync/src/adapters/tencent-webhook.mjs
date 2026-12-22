function stringifyField(val) {
  if (val === null || val === undefined) return "";
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return String(val).trim();
  }
  if (Array.isArray(val)) {
    return val
      .map((item) => {
        if (typeof item === "string" || typeof item === "number") return String(item).trim();
        if (!item || typeof item !== "object") return "";
        return String(item.text ?? item.name ?? item.title ?? item.value ?? "").trim();
      })
      .filter(Boolean)
      .join(", ");
  }
  if (typeof val === "object") {
    return String(val.text ?? val.name ?? val.title ?? val.value ?? "").trim();
  }
  return "";
}

function parseAttachments(val) {
  if (!val) return [];
  const items = Array.isArray(val) ? val : [val];
  const out = [];
  for (const item of items) {
    if (typeof item === "string" && /^https?:\/\//i.test(item)) {
      out.push({ url: item, filename: "screenshot.png" });
    } else if (item && typeof item === "object") {
      const url = item.url || item.image_url || item.file_url || item.download_url;
      if (url && /^https?:\/\//i.test(url)) {
        out.push({
          url,
          filename: item.name || item.filename || "screenshot.png",
          mimeType: item.mime_type || item.type || "",
          externalId: item.id || item.file_id || "",
        });
      }
    }
  }
  return out;
}

function normalizeDate(val) {
  const s = stringifyField(val);
  if (!s) return "";
  if (/^\d{10,13}$/.test(s)) {
    const num = Number(s);
    const d = new Date(num < 1e12 ? num * 1000 : num);
    return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
  }
  const m = s.match(/(\d{4})[./-](\d{1,2})[./-](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : "";
}

export class TencentWebhookAdapter {
  constructor(config, { fetchImpl = globalThis.fetch } = {}) {
    this.config = config;
    this.webhookCfg = config.adapter.tencentWebhook;
    this.fetch = fetchImpl;
  }

  get name() {
    return "tencent-webhook";
  }

  isConfigured() {
    return Boolean(this.webhookCfg.outboundUrl || this.config.inboundWebhookSecret);
  }

  canPoll() {
    return false;
  }

  canWriteBack() {
    return Boolean(this.webhookCfg.outboundUrl);
  }

  async pollRecords() {
    return [];
  }

  normalizeRecord(raw) {
    if (!raw || typeof raw !== "object") return null;
    const cols = this.config.mapping.columns;
    const values = raw.values || raw.fields || raw;
    const get = (logicalKey) => {
      const colName = cols[logicalKey];
      const fieldId = this.webhookCfg.fieldIdMap?.[logicalKey];
      return (
        (colName ? values[colName] : undefined) ??
        (fieldId ? values[fieldId] : undefined) ??
        values[logicalKey]
      );
    };

    const bugKey = stringifyField(get("bugKey"));
    const title = stringifyField(get("title"));
    if (!bugKey && !title) return null;

    return {
      sheetRecordId: raw.record_id || raw.recordId || raw.id || null,
      bugKey: bugKey || `ROW-${raw.record_id || "UNKNOWN"}`,
      title: title || bugKey,
      module: stringifyField(get("module")),
      severity: stringifyField(get("severity")),
      foundVersion: stringifyField(get("foundVersion")),
      isLegacy: stringifyField(get("isLegacy")),
      foundDate: normalizeDate(get("foundDate")),
      assignee: stringifyField(get("assignee")),
      status: stringifyField(get("status")),
      fixVersion: stringifyField(get("fixVersion")),
      remarks: stringifyField(get("remarks")),
      devFeedback: stringifyField(get("devFeedback")),
      relatesTo: stringifyField(get("relatesTo")),
      blocking: stringifyField(get("blocking")),
      blockedBy: stringifyField(get("blockedBy")),
      duplicate: stringifyField(get("duplicate")),
      parent: stringifyField(get("parent")),
      screenshots: parseAttachments(get("screenshots")),
      devScreenshots: parseAttachments(get("devScreenshots")),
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

  async updateRecord(recordId, fieldsByLogicalKey, context = {}) {
    if (!this.webhookCfg.outboundUrl) {
      return { skipped: true, reason: "outbound_webhook_url_not_configured" };
    }

    const cols = this.config.mapping.columns;
    const fieldIdMap = this.webhookCfg.fieldIdMap || {};
    const mappedValues = {};

    for (const [logicalKey, val] of Object.entries(fieldsByLogicalKey)) {
      if (val === undefined || val === null || val === "") continue;
      const targetKey = fieldIdMap[logicalKey] || cols[logicalKey] || logicalKey;
      mappedValues[targetKey] = val;
    }

    let body;
    if (this.webhookCfg.outboundFormat === "smartsheet") {
      if (recordId) {
        body = {
          update_records: [{ record_id: recordId, values: mappedValues }],
        };
      } else {
        body = {
          add_records: [{ values: mappedValues }],
        };
      }
    } else {
      body = {
        event: "plane.sync.update",
        bugKey: context.bugKey || null,
        recordId: recordId || null,
        planeIssueId: context.planeIssueId || null,
        fields: mappedValues,
      };
    }

    const res = await this.fetch(this.webhookCfg.outboundUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...this.webhookCfg.outboundHeaders,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Tencent SmartSheet webhook failed (${res.status}): ${text.slice(0, 400)}`);
    }

    return { updated: true, via: "tencent_webhook" };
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
