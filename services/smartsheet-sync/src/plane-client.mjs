import crypto from "node:crypto";

function normalizeArrayResponse(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

export class PlaneClient {
  constructor(planeConfig, { fetchImpl = globalThis.fetch } = {}) {
    this.config = planeConfig;
    this.fetch = fetchImpl;
    this.cache = {
      loadedAt: 0,
      states: [],
      labels: [],
      modules: [],
      members: [],
      workItemTypes: [],
      isIssueTypeEnabled: false,
      project: null,
    };
  }

  get projectBasePath() {
    return `/api/v1/workspaces/${encodeURIComponent(this.config.workspaceSlug)}/projects/${encodeURIComponent(this.config.projectId)}`;
  }

  async request(method, pathOrUrl, { body, headers = {}, expectedStatuses, maxRetries = 5 } = {}) {
    const url = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : `${this.config.apiBaseUrl}${pathOrUrl}`;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const reqHeaders = {
        "X-API-Key": this.config.apiKey,
        Accept: "application/json",
        ...headers,
      };
      const init = { method, headers: reqHeaders };
      if (body !== undefined) {
        if (body instanceof FormData || body instanceof Uint8Array || body instanceof Buffer) {
          init.body = body;
        } else {
          reqHeaders["Content-Type"] = "application/json";
          init.body = JSON.stringify(body);
        }
      }

      const res = await this.fetch(url, init);
      const text = await res.text();

      if (res.status === 429 && attempt < maxRetries) {
        const retryAfterRaw = res.headers.get("retry-after");
        const retryAfterSec = retryAfterRaw ? Number.parseFloat(retryAfterRaw) : NaN;
        const delayMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? Math.min(retryAfterSec * 1000, 30_000)
          : Math.min(1000 * 2 ** attempt, 16_000);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }

      let json = null;
      if (text) {
        try {
          json = JSON.parse(text);
        } catch {
          json = text;
        }
      }

      const ok = expectedStatuses ? expectedStatuses.includes(res.status) : res.ok;
      if (!ok) {
        const err = new Error(`Plane API ${method} ${url} failed (${res.status}): ${text.slice(0, 500)}`);
        err.status = res.status;
        err.body = json;
        throw err;
      }

      return { status: res.status, data: json };
    }
  }

  async refreshProjectMetadata(force = false) {
    const ttlMs = 5 * 60 * 1000;
    if (!force && this.cache.loadedAt && Date.now() - this.cache.loadedAt < ttlMs) {
      return this.cache;
    }

    const [statesRes, labelsRes, modulesRes, membersRes, projectRes, workItemTypesRes] = await Promise.all([
      this.request("GET", `${this.projectBasePath}/states/`),
      this.request("GET", `${this.projectBasePath}/labels/`),
      this.request("GET", `${this.projectBasePath}/modules/`),
      this.request("GET", `${this.projectBasePath}/members/`),
      this.request("GET", `${this.projectBasePath}/`).catch(() => ({ data: null })),
      this.request("GET", `${this.projectBasePath}/work-item-types/`).catch(() => ({
        data: { is_issue_type_enabled: false, results: [] },
      })),
    ]);

    this.cache = {
      loadedAt: Date.now(),
      states: normalizeArrayResponse(statesRes.data),
      labels: normalizeArrayResponse(labelsRes.data),
      modules: normalizeArrayResponse(modulesRes.data),
      members: normalizeArrayResponse(membersRes.data),
      workItemTypes: normalizeArrayResponse(workItemTypesRes.data),
      isIssueTypeEnabled: Boolean(workItemTypesRes.data?.is_issue_type_enabled),
      project: projectRes.data,
    };
    return this.cache;
  }

  async listWorkItemTypes(force = false) {
    await this.refreshProjectMetadata(force);
    return {
      isIssueTypeEnabled: Boolean(this.cache.isIssueTypeEnabled),
      types: this.cache.workItemTypes || [],
    };
  }

  findWorkItemType(idOrName) {
    if (!idOrName) return null;
    const raw = String(idOrName).trim();
    if (!raw) return null;
    const target = raw.toLowerCase();
    const list = this.cache.workItemTypes || [];
    const active = list.filter((t) => t && t.is_active !== false);
    const pool = active.length > 0 ? active : list;
    return (
      pool.find((t) => String(t.id || "").toLowerCase() === target) ||
      pool.find((t) => String(t.name || "").trim().toLowerCase() === target) ||
      null
    );
  }

  findWorkItemTypeById(typeId) {
    if (!typeId) return null;
    return (this.cache.workItemTypes || []).find((t) => String(t.id) === String(typeId)) || null;
  }

  findStateByName(name) {
    if (!name) return null;
    const target = String(name).trim().toLowerCase();
    return (
      this.cache.states.find((s) => String(s.name || "").trim().toLowerCase() === target) ||
      this.cache.states.find((s) => String(s.group || "").trim().toLowerCase() === target) ||
      null
    );
  }

  findStateById(stateId) {
    if (!stateId) return null;
    return this.cache.states.find((s) => String(s.id) === String(stateId)) || null;
  }

  findMemberByNameOrEmail(nameOrEmail, assigneeMap = {}) {
    if (!nameOrEmail) return null;
    const raw = String(nameOrEmail).trim();
    const mapped = assigneeMap[raw] || raw;
    const target = String(mapped).trim().toLowerCase();

    for (const item of this.cache.members) {
      const m = item.member || item;
      const candidates = [
        m.id,
        m.email,
        m.display_name,
        `${m.first_name || ""} ${m.last_name || ""}`.trim(),
        `${m.last_name || ""}${m.first_name || ""}`.trim(),
        m.first_name,
      ]
        .filter(Boolean)
        .map((s) => String(s).trim().toLowerCase());
      if (candidates.includes(target)) {
        return m;
      }
    }
    return null;
  }

  async ensureLabel(name, color = "#3f76ff") {
    const clean = String(name || "").trim();
    if (!clean) return null;
    await this.refreshProjectMetadata();
    const existing = this.cache.labels.find((l) => String(l.name || "").trim().toLowerCase() === clean.toLowerCase());
    if (existing) return existing;

    const { data } = await this.request("POST", `${this.projectBasePath}/labels/`, {
      body: { name: clean, color },
    });
    this.cache.labels.push(data);
    return data;
  }

  async ensureModule(name) {
    const clean = String(name || "").trim();
    if (!clean) return null;
    await this.refreshProjectMetadata();
    const existing = this.cache.modules.find((m) => String(m.name || "").trim().toLowerCase() === clean.toLowerCase());
    if (existing) return existing;

    const { data } = await this.request("POST", `${this.projectBasePath}/modules/`, {
      body: { name: clean },
    });
    this.cache.modules.push(data);
    return data;
  }

  async addIssueToModule(moduleId, issueId) {
    if (!moduleId || !issueId) return;
    await this.request("POST", `${this.projectBasePath}/modules/${moduleId}/module-issues/`, {
      body: { issues: [issueId] },
    });
  }

  async createOrUpdateWorkItem(payload, existingIssueId = null) {
    if (existingIssueId) {
      const patchPayload = { ...payload };
      delete patchPayload.external_id;
      delete patchPayload.external_source;
      const { data } = await this.request("PATCH", `${this.projectBasePath}/work-items/${existingIssueId}/`, {
        body: patchPayload,
      });
      return { action: "updated", issue: data };
    }

    const res = await this.request("POST", `${this.projectBasePath}/work-items/`, {
      body: payload,
      expectedStatuses: [200, 201, 409],
    });

    if (res.status === 409 && res.data?.id) {
      const existingId = res.data.id;
      const patchPayload = { ...payload };
      delete patchPayload.external_id;
      delete patchPayload.external_source;
      const { data } = await this.request("PATCH", `${this.projectBasePath}/work-items/${existingId}/`, {
        body: patchPayload,
      });
      return { action: "updated", issue: data };
    }

    return { action: "created", issue: res.data };
  }

  async patchWorkItem(issueId, payload) {
    const { data } = await this.request("PATCH", `${this.projectBasePath}/work-items/${issueId}/`, {
      body: payload,
    });
    return data;
  }

  async getWorkItem(issueId) {
    const { data } = await this.request("GET", `${this.projectBasePath}/work-items/${issueId}/`);
    return data;
  }

  async listAllWorkItems({ perPage = 100, expand = "state,assignees,labels" } = {}) {
    const all = [];
    let cursor = "";
    for (let page = 0; page < 100; page += 1) {
      const params = new URLSearchParams({ per_page: String(perPage) });
      if (expand) params.set("expand", expand);
      if (cursor) params.set("cursor", cursor);
      const { data } = await this.request("GET", `${this.projectBasePath}/work-items/?${params.toString()}`);
      const items = normalizeArrayResponse(data);
      all.push(...items);
      if (!data?.next_page_results || !data?.next_cursor || items.length === 0) {
        break;
      }
      cursor = String(data.next_cursor);
    }
    return all;
  }

  async listWorkItemComments(issueId) {
    const { data } = await this.request("GET", `${this.projectBasePath}/work-items/${issueId}/comments/`);
    return normalizeArrayResponse(data);
  }

  async addWorkItemLink(issueId, url, title = "腾讯文档原表") {
    if (!url) return null;
    const { data } = await this.request("POST", `${this.projectBasePath}/work-items/${issueId}/links/`, {
      body: { url, title },
    });
    return data;
  }

  async addWorkItemComment(issueId, commentHtml, { externalId, externalSource } = {}) {
    const body = { comment_html: commentHtml };
    if (externalId && externalSource) {
      body.external_id = externalId;
      body.external_source = externalSource;
    }
    const res = await this.request("POST", `${this.projectBasePath}/work-items/${issueId}/comments/`, {
      body,
      expectedStatuses: [200, 201, 409],
    });
    return { status: res.status, data: res.data };
  }

  async createWorkItemRelation(issueId, relationType, targetIssueIds) {
    if (!targetIssueIds || targetIssueIds.length === 0) return null;
    const { data } = await this.request("POST", `${this.projectBasePath}/work-items/${issueId}/relations/`, {
      body: {
        relation_type: relationType,
        issues: targetIssueIds,
      },
    });
    return data;
  }

  resolveUploadUrl(rawUrl) {
    if (!rawUrl) return rawUrl;
    if (/^https?:\/\//i.test(rawUrl)) {
      if (this.config.uploadBaseUrl) {
        const parsed = new URL(rawUrl);
        const target = new URL(this.config.uploadBaseUrl);
        parsed.protocol = target.protocol;
        parsed.host = target.host;
        return parsed.toString();
      }
      return rawUrl;
    }
    const base = this.config.uploadBaseUrl || this.config.apiBaseUrl;
    return `${base}${rawUrl.startsWith("/") ? "" : "/"}${rawUrl}`;
  }

  async uploadAttachment(issueId, { filename, mimeType, buffer, externalId, externalSource }) {
    const size = buffer.length;
    const extId =
      externalId ||
      crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 32);

    const reqBody = {
      name: filename,
      type: mimeType,
      size,
      external_id: extId,
      external_source: externalSource,
    };

    const presignRes = await this.request("POST", `${this.projectBasePath}/work-items/${issueId}/attachments/`, {
      body: reqBody,
      expectedStatuses: [200, 201, 409],
    });

    if (presignRes.status === 409) {
      const existingId = presignRes.data?.id || null;
      const existingUrl = existingId ? this.buildAttachmentUrl(issueId, existingId) : null;
      return { alreadyExists: true, assetId: existingId, assetUrl: existingUrl };
    }

    const { upload_data: uploadData, asset_id: assetId, asset_url: assetUrl } = presignRes.data;
    if (!uploadData?.url || !assetId) {
      throw new Error(`Invalid attachment presign response: ${JSON.stringify(presignRes.data)}`);
    }

    const form = new FormData();
    for (const [k, v] of Object.entries(uploadData.fields || {})) {
      form.append(k, String(v));
    }
    form.append("file", new Blob([buffer], { type: mimeType }), filename);

    const uploadUrl = this.resolveUploadUrl(uploadData.url);
    const s3Res = await this.fetch(uploadUrl, { method: "POST", body: form });
    if (!s3Res.ok && s3Res.status !== 204) {
      const s3Text = await s3Res.text();
      throw new Error(`Attachment binary upload failed (${s3Res.status}): ${s3Text.slice(0, 400)}`);
    }

    await this.request("PATCH", `${this.projectBasePath}/work-items/${issueId}/attachments/${assetId}/`, {
      body: { is_uploaded: true },
      expectedStatuses: [200, 204],
    });

    return {
      alreadyExists: false,
      assetId,
      assetUrl: assetUrl || this.buildAttachmentUrl(issueId, assetId),
    };
  }

  buildAttachmentUrl(issueId, assetId) {
    return `/api/assets/v2/workspaces/${encodeURIComponent(this.config.workspaceSlug)}/projects/${encodeURIComponent(this.config.projectId)}/issues/${encodeURIComponent(issueId)}/attachments/${encodeURIComponent(assetId)}/`;
  }

  buildIssueWebUrl(issue) {
    if (!this.config.webUrl) return "";
    const identifier = this.cache.project?.identifier;
    if (identifier && issue?.sequence_id) {
      return `${this.config.webUrl}/${this.config.workspaceSlug}/browse/${identifier}-${issue.sequence_id}/`;
    }
    if (issue?.id) {
      return `${this.config.webUrl}/${this.config.workspaceSlug}/projects/${this.config.projectId}/issues/${issue.id}`;
    }
    return "";
  }
}

export function verifyPlaneSignature(rawBody, signatureHeader, secretKey) {
  if (!secretKey) return true;
  if (!signatureHeader) return false;
  const expected = crypto.createHmac("sha256", secretKey).update(rawBody).digest("hex");
  const a = Buffer.from(String(signatureHeader).trim(), "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
