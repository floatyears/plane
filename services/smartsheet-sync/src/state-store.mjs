import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const INITIAL_STATE = {
  version: 1,
  recordsByBugKey: {},
  bugKeyByPlaneIssueId: {},
  bugKeyBySheetRecordId: {},
  syncedAttachments: {},
  syncedLinks: {},
  syncedRelations: {},
  syncedComments: {},
  savedMapping: null,
  savedMappingBySignature: {},
  recentEvents: [],
  stats: {
    lastPollAt: null,
    lastPollResult: null,
    totalToPlane: 0,
    totalToSheet: 0,
    totalErrors: 0,
  },
};

export function hashObject(value) {
  const stable = JSON.stringify(value, (_, v) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return Object.keys(v)
        .sort()
        .reduce((acc, k) => {
          acc[k] = v[k];
          return acc;
        }, {});
    }
    return v;
  });
  return crypto.createHash("sha256").update(stable).digest("hex");
}

export class StateStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.state = structuredClone(INITIAL_STATE);
    this.load();
  }

  load() {
    if (!this.filePath || !fs.existsSync(this.filePath)) {
      return;
    }
    try {
      const raw = fs.readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(raw);
      this.state = {
        ...structuredClone(INITIAL_STATE),
        ...parsed,
        stats: {
          ...structuredClone(INITIAL_STATE.stats),
          ...(parsed.stats || {}),
        },
      };
    } catch (err) {
      console.warn(`[state-store] Failed to load ${this.filePath}, starting fresh: ${err.message}`);
      this.state = structuredClone(INITIAL_STATE);
    }
  }

  save() {
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const serialized = JSON.stringify(this.state, null, 2);
    const tmp = `${this.filePath}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}.tmp`;
    fs.writeFileSync(tmp, serialized, "utf8");
    try {
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      if (err && (err.code === "EPERM" || err.code === "EBUSY" || err.code === "EXDEV")) {
        fs.writeFileSync(this.filePath, serialized, "utf8");
        fs.rmSync(tmp, { force: true });
      } else {
        fs.rmSync(tmp, { force: true });
        throw err;
      }
    }
  }

  getRecordByBugKey(bugKey) {
    return this.state.recordsByBugKey[bugKey] || null;
  }

  getBugKeyByPlaneIssueId(issueId) {
    return this.state.bugKeyByPlaneIssueId[issueId] || null;
  }

  getBugKeyBySheetRecordId(recordId) {
    return this.state.bugKeyBySheetRecordId[recordId] || null;
  }

  upsertMapping({ bugKey, planeIssueId, planeSequenceId, sheetRecordId, lastSheetHash, lastPlaneHash, lastSource }) {
    const existing = this.state.recordsByBugKey[bugKey] || {};
    const updated = {
      bugKey,
      planeIssueId: planeIssueId ?? existing.planeIssueId ?? null,
      planeSequenceId: planeSequenceId ?? existing.planeSequenceId ?? null,
      sheetRecordId: sheetRecordId ?? existing.sheetRecordId ?? null,
      lastSheetHash: lastSheetHash ?? existing.lastSheetHash ?? null,
      lastPlaneHash: lastPlaneHash ?? existing.lastPlaneHash ?? null,
      lastSource: lastSource ?? existing.lastSource ?? null,
      lastSyncedAt: Date.now(),
    };
    this.state.recordsByBugKey[bugKey] = updated;
    if (updated.planeIssueId) {
      this.state.bugKeyByPlaneIssueId[updated.planeIssueId] = bugKey;
    }
    if (updated.sheetRecordId) {
      this.state.bugKeyBySheetRecordId[updated.sheetRecordId] = bugKey;
    }
    this.save();
    return updated;
  }

  isWithinEchoWindow(bugKey, expectedSource, suppressionSeconds) {
    const rec = this.getRecordByBugKey(bugKey);
    if (!rec || rec.lastSource !== expectedSource || !rec.lastSyncedAt) return false;
    return Date.now() - rec.lastSyncedAt < suppressionSeconds * 1000;
  }

  hasAttachment(key) {
    return Boolean(this.state.syncedAttachments[key]);
  }

  markAttachment(key, assetId) {
    this.state.syncedAttachments[key] = { assetId, syncedAt: Date.now() };
    this.save();
  }

  hasLink(issueId, url) {
    return Boolean(this.state.syncedLinks[`${issueId}|${url}`]);
  }

  markLink(issueId, url) {
    this.state.syncedLinks[`${issueId}|${url}`] = Date.now();
    this.save();
  }

  hasRelation(fromIssueId, relationType, toIssueId) {
    return Boolean(this.state.syncedRelations[`${fromIssueId}|${relationType}|${toIssueId}`]);
  }

  markRelation(fromIssueId, relationType, toIssueId) {
    this.state.syncedRelations[`${fromIssueId}|${relationType}|${toIssueId}`] = Date.now();
    this.save();
  }

  hasComment(key) {
    return Boolean(this.state.syncedComments[key]);
  }

  markComment(key, commentId) {
    this.state.syncedComments[key] = { commentId, syncedAt: Date.now() };
    this.save();
  }

  recordEvent(event) {
    this.state.recentEvents.unshift({
      at: new Date().toISOString(),
      ...event,
    });
    if (this.state.recentEvents.length > 50) {
      this.state.recentEvents.length = 50;
    }
    this.save();
  }

  updatePollStats(result) {
    this.state.stats.lastPollAt = new Date().toISOString();
    this.state.stats.lastPollResult = result;
    this.save();
  }

  incrementStat(field, by = 1) {
    this.state.stats[field] = (this.state.stats[field] || 0) + by;
    this.save();
  }

  getSavedMapping(headerSignature = "") {
    if (headerSignature && this.state.savedMappingBySignature?.[headerSignature]) {
      return this.state.savedMappingBySignature[headerSignature];
    }
    return this.state.savedMapping || null;
  }

  saveMapping(mappingPayload, headerSignature = "") {
    const prev =
      (headerSignature && this.state.savedMappingBySignature?.[headerSignature]) ||
      this.state.savedMapping ||
      {};
    const hasColumns = mappingPayload?.columns && typeof mappingPayload.columns === "object";
    const hasDefaultTypeId =
      mappingPayload && Object.prototype.hasOwnProperty.call(mappingPayload, "defaultTypeId");
    const clean = {
      columns: hasColumns ? { ...mappingPayload.columns } : { ...(prev.columns || {}) },
      defaultTypeId: hasDefaultTypeId
        ? mappingPayload.defaultTypeId === null || mappingPayload.defaultTypeId === undefined
          ? null
          : String(mappingPayload.defaultTypeId).trim()
        : (prev.defaultTypeId ?? null),
      updatedAt: new Date().toISOString(),
    };
    this.state.savedMapping = clean;
    if (headerSignature) {
      if (!this.state.savedMappingBySignature) {
        this.state.savedMappingBySignature = {};
      }
      this.state.savedMappingBySignature[headerSignature] = clean;
      // Keep at most 20 recent header signatures
      const keys = Object.keys(this.state.savedMappingBySignature);
      if (keys.length > 20) {
        delete this.state.savedMappingBySignature[keys[0]];
      }
    }
    this.save();
    return clean;
  }

  getSummary() {
    return {
      mappedRecords: Object.keys(this.state.recordsByBugKey).length,
      syncedAttachments: Object.keys(this.state.syncedAttachments).length,
      syncedRelations: Object.keys(this.state.syncedRelations).length,
      hasSavedMapping: Boolean(this.state.savedMapping),
      stats: this.state.stats,
      recentEvents: this.state.recentEvents.slice(0, 15),
    };
  }
}
