import crypto from "node:crypto";
import { hashObject } from "./state-store.mjs";

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function splitBugKeys(raw, patternStr = "BUG-\\d+") {
  if (!raw) return [];
  const re = new RegExp(patternStr, "gi");
  const matches = String(raw).match(re);
  if (matches && matches.length > 0) {
    return [...new Set(matches.map((m) => m.toUpperCase()))];
  }
  return String(raw)
    .split(/[,，、;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function extractRelationsFromRecord(record, mapping) {
  const patternStr = mapping.relations?.bugKeyPattern || "BUG-\\d+";
  const selfKey = String(record.bugKey || "").toUpperCase();
  const relations = {
    relates_to: new Set(),
    blocking: new Set(),
    blocked_by: new Set(),
    duplicate: new Set(),
    parent: null,
  };

  for (const key of splitBugKeys(record.relatesTo, patternStr)) {
    if (key !== selfKey) relations.relates_to.add(key);
  }
  for (const key of splitBugKeys(record.blocking, patternStr)) {
    if (key !== selfKey) relations.blocking.add(key);
  }
  for (const key of splitBugKeys(record.blockedBy, patternStr)) {
    if (key !== selfKey) relations.blocked_by.add(key);
  }
  for (const key of splitBugKeys(record.duplicate, patternStr)) {
    if (key !== selfKey) relations.duplicate.add(key);
  }
  const parents = splitBugKeys(record.parent, patternStr).filter((k) => k !== selfKey);
  if (parents.length > 0) {
    relations.parent = parents[0];
  }

  if (mapping.relations?.parseMentionsInRemarks && record.remarks) {
    const text = String(record.remarks);
    const re = new RegExp(`([^\\n。；;]*?)(${patternStr})`, "gi");
    let m;
    while ((m = re.exec(text)) !== null) {
      const ctx = m[1] || "";
      const key = m[2].toUpperCase();
      if (key === selfKey) continue;
      if (/重复|同\s*$|duplicate/i.test(ctx)) {
        relations.duplicate.add(key);
      } else if (/被.*阻塞|blocked\s*by/i.test(ctx)) {
        relations.blocked_by.add(key);
      } else if (/阻塞|blocking/i.test(ctx)) {
        relations.blocking.add(key);
      } else {
        relations.relates_to.add(key);
      }
    }
  }

  return {
    relates_to: [...relations.relates_to],
    blocking: [...relations.blocking],
    blocked_by: [...relations.blocked_by],
    duplicate: [...relations.duplicate],
    parent: relations.parent,
  };
}

function splitRemarksAndFeedback(record) {
  const rawRemarks = String(record.remarks || "").trim();
  let mainRemarks = rawRemarks;
  let devFeedback = String(record.devFeedback || "").trim();

  if (!devFeedback && rawRemarks) {
    const match = rawRemarks.match(/(?:^|\n)\s*开发反馈[:：]\s*([\s\S]+)$/);
    if (match) {
      devFeedback = match[1].trim();
      mainRemarks = rawRemarks.slice(0, match.index).trim();
    }
  }

  return { mainRemarks, devFeedback };
}

function resolvePriority(rawSeverity, priorityMap) {
  const clean = String(rawSeverity || "").trim();
  if (!clean) return "none";
  if (priorityMap[clean]) return priorityMap[clean];

  // Support star ratings like ★★★★★ / ★★★☆☆ / ☆☆☆☆☆
  if (/[★☆⭐]/.test(clean)) {
    const filled = (clean.match(/[★⭐]/g) || []).length;
    if (filled >= 5) return "urgent";
    if (filled === 4) return "high";
    if (filled === 3) return "medium";
    if (filled >= 1) return "low";
    return "none";
  }
  return "none";
}

function buildDescriptionHtml(record, mainRemarks) {
  const metaRows = [];
  if (record.bugKey) metaRows.push(`<li><strong>BUG编号：</strong>${escapeHtml(record.bugKey)}</li>`);
  if (record.module) metaRows.push(`<li><strong>所属模块/系统：</strong>${escapeHtml(record.module)}</li>`);
  if (record.foundVersion) metaRows.push(`<li><strong>发现版本：</strong>${escapeHtml(record.foundVersion)}</li>`);
  if (record.fixVersion) metaRows.push(`<li><strong>修复版本：</strong>${escapeHtml(record.fixVersion)}</li>`);
  if (record.isLegacy) metaRows.push(`<li><strong>是否上期遗留：</strong>${escapeHtml(record.isLegacy)}</li>`);
  if (record.foundDate) metaRows.push(`<li><strong>发现日期：</strong>${escapeHtml(record.foundDate)}</li>`);

  const parts = [];
  if (mainRemarks) {
    const formatted = escapeHtml(mainRemarks).replace(/\r?\n/g, "<br/>");
    parts.push(`<p>${formatted}</p>`);
  }
  if (metaRows.length > 0) {
    parts.push(`<ul>${metaRows.join("")}</ul>`);
  }
  return parts.length > 0 ? parts.join("") : "<p></p>";
}

function computeSheetContentHash(record, resolvedTypeId = "") {
  return hashObject({
    bugKey: record.bugKey,
    title: record.title,
    workItemType: resolvedTypeId || record.workItemType || "",
    module: record.module,
    severity: record.severity,
    foundVersion: record.foundVersion,
    isLegacy: record.isLegacy,
    foundDate: record.foundDate,
    assignee: record.assignee,
    status: record.status,
    fixVersion: record.fixVersion,
    remarks: record.remarks,
    devFeedback: record.devFeedback,
    relatesTo: record.relatesTo,
    blocking: record.blocking,
    blockedBy: record.blockedBy,
    duplicate: record.duplicate,
    parent: record.parent,
  });
}

export class SyncEngine {
  constructor({ config, planeClient, adapter, stateStore }) {
    this.config = config;
    this.plane = planeClient;
    this.adapter = adapter;
    this.store = stateStore;
    this.pollInFlight = false;
  }

  async runPollSync() {
    if (this.pollInFlight) {
      return { skipped: true, reason: "poll_already_running" };
    }
    if (!this.adapter.canPoll()) {
      return { skipped: true, reason: `adapter_${this.adapter.name}_does_not_support_polling` };
    }

    this.pollInFlight = true;
    try {
      const records = await this.adapter.pollRecords();
      const result = await this.syncRecordsToPlane(records, { sourceLabel: `poll:${this.adapter.name}` });
      this.store.updatePollStats(result);
      return result;
    } finally {
      this.pollInFlight = false;
    }
  }

  async syncRecordsToPlane(
    records,
    { sourceLabel = "smartsheet", force = false, sourceDocUrlOverride = "", defaultTypeId = undefined } = {},
  ) {
    if (this.config.syncDirection === "to_sheet") {
      return { skipped: true, reason: "sync_direction_is_to_sheet" };
    }

    const effectiveSourceDocUrl = (sourceDocUrlOverride || this.config.sourceDocUrl || "").trim();
    await this.plane.refreshProjectMetadata();

    const resolveTypeId = (rawValue) => {
      const clean = String(rawValue || "").trim();
      if (!clean) return "";
      const matched = this.plane.findWorkItemType(clean);
      if (matched?.id) return String(matched.id);
      // Allow passing a raw UUID directly even if metadata endpoint is unavailable
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)) {
        return clean;
      }
      return "";
    };

    const resolvedDefaultTypeId =
      defaultTypeId !== undefined
        ? resolveTypeId(defaultTypeId)
        : resolveTypeId(this.config.defaultWorkItemType);

    const summary = {
      source: sourceLabel,
      total: records.length,
      created: 0,
      updated: 0,
      skipped: 0,
      attachmentsUploaded: 0,
      relationsCreated: 0,
      errors: [],
    };

    // Pass 1: Upsert Work Items, labels, modules, comments, links, and attachments
    for (const record of records) {
      try {
        const bugKey = String(record.bugKey || "").trim();
        if (!bugKey) {
          summary.skipped += 1;
          continue;
        }

        const resolvedTypeId = resolveTypeId(record.workItemType) || resolvedDefaultTypeId;
        const sheetHash = computeSheetContentHash(record, resolvedTypeId);
        const existingMap = this.store.getRecordByBugKey(bugKey);

        if (!force && existingMap && existingMap.lastSheetHash === sheetHash) {
          // Even if text hasn't changed, still process new attachments in case they were added
          if (existingMap.planeIssueId) {
            summary.attachmentsUploaded += await this.syncAttachmentsForRecord(existingMap.planeIssueId, record);
          }
          summary.skipped += 1;
          continue;
        }

        if (!force && this.store.isWithinEchoWindow(bugKey, "plane", this.config.echoSuppressionSeconds)) {
          summary.skipped += 1;
          continue;
        }

        const { mainRemarks, devFeedback } = splitRemarksAndFeedback(record);
        const mapping = this.config.mapping;
        const issueName =
          this.config.prefixBugKeyInTitle && !record.title.includes(bugKey)
            ? `[${bugKey}] ${record.title}`.slice(0, 255)
            : record.title.slice(0, 255);

        const priority = resolvePriority(record.severity, mapping.priorityMap);
        const mappedStateName = mapping.stateMap[record.status] || record.status;
        const stateObj = this.plane.findStateByName(mappedStateName);

        const assigneeIds = [];
        if (record.assignee) {
          for (const person of record.assignee.split(/[,，、;]+/).map((s) => s.trim()).filter(Boolean)) {
            const member = this.plane.findMemberByNameOrEmail(person, mapping.assigneeMap);
            if (member?.id) assigneeIds.push(member.id);
          }
        }

        const labelIds = [];
        const addLabelIfPresent = async (labelName, color) => {
          if (!labelName) return;
          const lbl = await this.plane.ensureLabel(labelName, color);
          if (lbl?.id) labelIds.push(lbl.id);
        };

        if (record.module && ["label", "both"].includes(this.config.syncModuleAs)) {
          await addLabelIfPresent(record.module, "#3f76ff");
        }
        if (record.foundVersion) {
          await addLabelIfPresent(`发现:${record.foundVersion}`, "#8b5cf6");
        }
        if (record.fixVersion) {
          await addLabelIfPresent(`修复:${record.fixVersion}`, "#10b981");
        }
        if (/^(是|yes|true|1)$/i.test(record.isLegacy)) {
          await addLabelIfPresent("上期遗留", "#f59e0b");
        }

        const workItemPayload = {
          name: issueName,
          description_html: buildDescriptionHtml(record, mainRemarks),
          priority,
          external_id: bugKey,
          external_source: this.config.externalSource,
        };
        if (stateObj?.id) workItemPayload.state = stateObj.id;
        if (resolvedTypeId) workItemPayload.type_id = resolvedTypeId;
        if (assigneeIds.length > 0) workItemPayload.assignees = assigneeIds;
        if (labelIds.length > 0) workItemPayload.labels = [...new Set(labelIds)];
        if (record.foundDate) workItemPayload.start_date = record.foundDate;

        const { action, issue } = await this.plane.createOrUpdateWorkItem(
          workItemPayload,
          existingMap?.planeIssueId || null,
        );

        if (action === "created") summary.created += 1;
        else summary.updated += 1;

        // Persist issue ID mapping immediately so Pass 2 relations & retries know this issue exists
        this.store.upsertMapping({
          bugKey,
          planeIssueId: issue.id,
          planeSequenceId: issue.sequence_id,
          sheetRecordId: record.sheetRecordId || existingMap?.sheetRecordId || null,
          lastSource: "sheet",
        });

        if (record.module && ["module", "both"].includes(this.config.syncModuleAs)) {
          const mod = await this.plane.ensureModule(record.module);
          if (mod?.id) {
            await this.plane.addIssueToModule(mod.id, issue.id);
          }
        }

        if (devFeedback) {
          const commentHash = crypto.createHash("sha256").update(`${bugKey}|${devFeedback}`).digest("hex").slice(0, 24);
          const commentExtId = `feedback-${commentHash}`;
          if (!this.store.hasComment(commentExtId)) {
            const commentHtml = `<p><strong>开发反馈（来自腾讯文档）：</strong><br/>${escapeHtml(devFeedback).replace(/\r?\n/g, "<br/>")}</p>`;
            const res = await this.plane.addWorkItemComment(issue.id, commentHtml, {
              externalId: commentExtId,
              externalSource: this.config.externalSource,
            });
            this.store.markComment(commentExtId, res.data?.id || commentExtId);
          }
        }

        if (effectiveSourceDocUrl && !this.store.hasLink(issue.id, effectiveSourceDocUrl)) {
          await this.plane.addWorkItemLink(issue.id, effectiveSourceDocUrl, "腾讯文档原表");
          this.store.markLink(issue.id, effectiveSourceDocUrl);
        }

        summary.attachmentsUploaded += await this.syncAttachmentsForRecord(issue.id, record);

        this.store.upsertMapping({
          bugKey,
          planeIssueId: issue.id,
          planeSequenceId: issue.sequence_id,
          sheetRecordId: record.sheetRecordId || existingMap?.sheetRecordId || null,
          lastSheetHash: sheetHash,
          lastSource: "sheet",
        });
        this.store.incrementStat("totalToPlane", 1);
      } catch (err) {
        this.store.incrementStat("totalErrors", 1);
        summary.errors.push({ bugKey: record.bugKey, error: err.message });
      }
    }

    // Pass 2: Establish Work Item Relations & Parent links between bugs
    for (const record of records) {
      try {
        const bugKey = String(record.bugKey || "").trim();
        const fromMap = this.store.getRecordByBugKey(bugKey);
        if (!fromMap?.planeIssueId) continue;

        const rels = extractRelationsFromRecord(record, this.config.mapping);

        if (rels.parent) {
          const parentMap = this.store.getRecordByBugKey(rels.parent);
          if (
            parentMap?.planeIssueId &&
            !this.store.hasRelation(fromMap.planeIssueId, "parent", parentMap.planeIssueId)
          ) {
            await this.plane.patchWorkItem(fromMap.planeIssueId, { parent: parentMap.planeIssueId });
            this.store.markRelation(fromMap.planeIssueId, "parent", parentMap.planeIssueId);
            summary.relationsCreated += 1;
          }
        }

        for (const relationType of ["relates_to", "blocking", "blocked_by", "duplicate"]) {
          const targets = [];
          for (const targetBugKey of rels[relationType]) {
            const targetMap = this.store.getRecordByBugKey(targetBugKey);
            if (!targetMap?.planeIssueId) continue;
            if (this.store.hasRelation(fromMap.planeIssueId, relationType, targetMap.planeIssueId)) continue;
            targets.push({ bugKey: targetBugKey, issueId: targetMap.planeIssueId });
          }
          if (targets.length > 0) {
            await this.plane.createWorkItemRelation(
              fromMap.planeIssueId,
              relationType,
              targets.map((t) => t.issueId),
            );
            for (const t of targets) {
              this.store.markRelation(fromMap.planeIssueId, relationType, t.issueId);
            }
            summary.relationsCreated += targets.length;
          }
        }
      } catch (err) {
        this.store.incrementStat("totalErrors", 1);
        summary.errors.push({ bugKey: record.bugKey, phase: "relations", error: err.message });
      }
    }

    this.store.recordEvent({
      direction: "to_plane",
      source: sourceLabel,
      created: summary.created,
      updated: summary.updated,
      skipped: summary.skipped,
      attachmentsUploaded: summary.attachmentsUploaded,
      relationsCreated: summary.relationsCreated,
      errors: summary.errors.length,
    });

    return summary;
  }

  async syncAttachmentsForRecord(issueId, record) {
    let uploaded = 0;
    const allItems = [
      ...(record.screenshots || []).map((a, idx) => ({ ...a, prefix: "screenshot", idx })),
      ...(record.devScreenshots || []).map((a, idx) => ({ ...a, prefix: "dev-feedback", idx })),
    ];

    for (const item of allItems) {
      const downloaded = await this.adapter.downloadAttachment(item);
      if (!downloaded?.buffer || downloaded.buffer.length === 0) continue;

      const digest = crypto.createHash("sha256").update(downloaded.buffer).digest("hex").slice(0, 24);
      const extId = item.externalId || `${item.prefix}-${digest}`;
      const storeKey = `${issueId}|${extId}`;
      if (this.store.hasAttachment(storeKey)) continue;

      const safeFilename = `${item.prefix}_${item.idx + 1}_${downloaded.filename || "image.png"}`;
      const result = await this.plane.uploadAttachment(issueId, {
        filename: safeFilename,
        mimeType: downloaded.mimeType || "image/png",
        buffer: downloaded.buffer,
        externalId: extId,
        externalSource: this.config.externalSource,
      });
      this.store.markAttachment(storeKey, result.assetId || extId);
      if (!result.alreadyExists) uploaded += 1;
    }

    return uploaded;
  }

  async handlePlaneWebhook(payload) {
    if (this.config.syncDirection === "to_plane") {
      return { skipped: true, reason: "sync_direction_is_to_plane" };
    }
    if (!this.adapter.canWriteBack()) {
      return { skipped: true, reason: "adapter_writeback_not_configured" };
    }

    const event = payload?.event;
    const action = payload?.action;
    const data = payload?.data;

    if (!data || (event !== "issue" && event !== "issue_comment")) {
      return { skipped: true, reason: `ignored_event_${event}` };
    }

    // Filter to configured project
    const eventProjectId = data.project || data.project_id;
    if (this.config.plane.projectId && eventProjectId && String(eventProjectId) !== String(this.config.plane.projectId)) {
      return { skipped: true, reason: "different_project" };
    }

    if (event === "issue_comment") {
      return this.handlePlaneCommentWebhook(action, data);
    }
    return this.handlePlaneIssueWebhook(action, data);
  }

  async handlePlaneIssueWebhook(action, issue) {
    if (action === "delete") {
      return { skipped: true, reason: "delete_not_synced_to_sheet" };
    }

    await this.plane.refreshProjectMetadata();

    const bugKey =
      issue.external_id ||
      this.store.getBugKeyByPlaneIssueId(issue.id) ||
      this.extractBugKeyFromTitle(issue.name);

    if (!bugKey) {
      return { skipped: true, reason: "issue_not_mapped_to_bug_key" };
    }

    if (this.store.isWithinEchoWindow(bugKey, "sheet", this.config.echoSuppressionSeconds)) {
      return { skipped: true, reason: "echo_suppressed", bugKey };
    }

    const mapping = this.config.mapping;
    const stateObj =
      (issue.state && typeof issue.state === "object" ? issue.state : null) ||
      this.plane.findStateById(issue.state || issue.state_id);

    const stateName = stateObj?.name || "";
    const sheetStatus = mapping.reverseStateMap[stateName] || stateName;
    const sheetSeverity = mapping.reversePriorityMap[issue.priority] || "";
    const assigneeNames = Array.isArray(issue.assignees)
      ? issue.assignees
          .map((a) => (typeof a === "object" ? a.display_name || a.first_name || a.email : ""))
          .filter(Boolean)
          .join(", ")
      : "";

    const planeUrl = this.plane.buildIssueWebUrl(issue);

    const fieldsToWrite = {
      bugKey,
      status: sheetStatus,
      severity: sheetSeverity,
      planeUrl,
    };
    if (assigneeNames) fieldsToWrite.assignee = assigneeNames;

    const planeHash = hashObject(fieldsToWrite);
    const existingMap = this.store.getRecordByBugKey(bugKey);
    if (existingMap?.lastPlaneHash === planeHash) {
      return { skipped: true, reason: "no_plane_changes", bugKey };
    }

    const result = await this.adapter.updateRecord(existingMap?.sheetRecordId || null, fieldsToWrite, {
      bugKey,
      planeIssueId: issue.id,
    });

    this.store.upsertMapping({
      bugKey,
      planeIssueId: issue.id,
      planeSequenceId: issue.sequence_id,
      sheetRecordId: existingMap?.sheetRecordId || null,
      lastPlaneHash: planeHash,
      lastSource: "plane",
    });
    this.store.incrementStat("totalToSheet", 1);
    this.store.recordEvent({
      direction: "to_sheet",
      event: "issue",
      bugKey,
      status: sheetStatus,
      result,
    });

    return { synced: true, bugKey, fields: fieldsToWrite, result };
  }

  async handlePlaneCommentWebhook(action, comment) {
    if (!this.config.syncCommentsToSheet || action !== "create") {
      return { skipped: true, reason: "comment_sync_disabled_or_not_create" };
    }
    if (comment.external_source === this.config.externalSource) {
      return { skipped: true, reason: "comment_originated_from_sheet" };
    }

    const issueId = comment.issue || comment.issue_id;
    const bugKey = this.store.getBugKeyByPlaneIssueId(issueId);
    if (!bugKey) {
      return { skipped: true, reason: "comment_issue_not_mapped" };
    }

    const existingMap = this.store.getRecordByBugKey(bugKey);
    const plainText = stripHtml(comment.comment_html || comment.comment_stripped || "");
    if (!plainText) {
      return { skipped: true, reason: "empty_comment" };
    }

    const result = await this.adapter.updateRecord(
      existingMap?.sheetRecordId || null,
      {
        bugKey,
        devFeedback: plainText,
      },
      { bugKey, planeIssueId: issueId },
    );

    this.store.upsertMapping({
      bugKey,
      planeIssueId: issueId,
      lastSource: "plane",
    });
    this.store.incrementStat("totalToSheet", 1);
    this.store.recordEvent({
      direction: "to_sheet",
      event: "issue_comment",
      bugKey,
      result,
    });

    return { synced: true, bugKey, devFeedback: plainText, result };
  }

  extractBugKeyFromTitle(title) {
    const patternStr = this.config.mapping.relations?.bugKeyPattern || "BUG-\\d+";
    const m = String(title || "").match(new RegExp(patternStr, "i"));
    return m ? m[0].toUpperCase() : null;
  }
}
