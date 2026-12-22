import zlib from "node:zlib";

function escapeXml(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|div)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function colIndexToLetters(idx) {
  let n = idx + 1;
  let letters = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZipBuffer(filesMap) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const [name, content] of Object.entries(filesMap)) {
    const nameBuf = Buffer.from(name, "utf8");
    const contentBuf = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    const compressed = zlib.deflateRawSync(contentBuf);
    const checksum = crc32(contentBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(contentBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt32LE(checksum, 16);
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

export function buildXlsxBuffer(headers, rows, { sheetName = "BUG列表" } = {}) {
  const safeSheetName = String(sheetName || "BUG列表")
    .replace(/[\\/?*[\]:]/g, "_")
    .slice(0, 31);

  const widths = headers.map((h, idx) => {
    let maxLen = String(h).length * 2 + 4;
    for (const row of rows) {
      const cellStr = String(row[idx] ?? "");
      const firstLine = cellStr.split(/\r?\n/)[0] || "";
      maxLen = Math.max(maxLen, Math.min(55, firstLine.length + 4));
    }
    return Math.min(55, Math.max(12, maxLen));
  });

  const colsXml = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("");

  const renderRow = (values, rowNum, styleIndex) => {
    const cells = values
      .map((val, colIdx) => {
        const ref = `${colIndexToLetters(colIdx)}${rowNum}`;
        const text = escapeXml(val);
        return `<c r="${ref}" t="inlineStr" s="${styleIndex}"><is><t xml:space="preserve">${text}</t></is></c>`;
      })
      .join("");
    return `<row r="${rowNum}">${cells}</row>`;
  };

  const rowsXml = [
    renderRow(headers, 1, 1),
    ...rows.map((r, i) => renderRow(r, i + 2, 2)),
  ].join("");

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Microsoft YaHei"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft YaHei"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF43A047"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1">
      <alignment vertical="top" wrapText="1"/>
    </xf>
  </cellXfs>
</styleSheet>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="${escapeXml(safeSheetName)}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  return createZipBuffer({
    "[Content_Types].xml": contentTypesXml,
    "_rels/.rels": rootRelsXml,
    "xl/workbook.xml": workbookXml,
    "xl/_rels/workbook.xml.rels": workbookRelsXml,
    "xl/styles.xml": stylesXml,
    "xl/worksheets/sheet1.xml": sheetXml,
  });
}

function resolveMemberName(assignee, membersCache) {
  if (!assignee) return "";
  if (typeof assignee === "object") {
    return assignee.display_name || `${assignee.first_name || ""} ${assignee.last_name || ""}`.trim() || assignee.email || "";
  }
  const found = membersCache.find((item) => {
    const m = item.member || item;
    return String(m.id) === String(assignee);
  });
  const m = found?.member || found;
  return m ? m.display_name || `${m.first_name || ""} ${m.last_name || ""}`.trim() || m.email || "" : "";
}

function resolveLabelNames(labels, labelsCache) {
  if (!Array.isArray(labels)) return [];
  return labels
    .map((lbl) => {
      if (typeof lbl === "object" && lbl?.name) return lbl.name;
      const found = labelsCache.find((item) => String(item.id) === String(lbl));
      return found?.name || "";
    })
    .filter(Boolean);
}

export async function exportPlaneBugsToXlsx({ planeClient, config, includeComments = true }) {
  await planeClient.refreshProjectMetadata();
  const issues = await planeClient.listAllWorkItems();
  const cols = config.mapping.columns;
  const reverseStateMap = config.mapping.reverseStateMap || {};
  const reversePriorityMap = config.mapping.reversePriorityMap || {};

  const headers = [
    cols.bugKey || "BUG编号",
    cols.title || "BUG标题",
    cols.workItemType || "工作项类型",
    cols.module || "所属模块/系统",
    cols.severity || "BUG等级",
    cols.foundVersion || "发现版本",
    cols.isLegacy || "是否上期遗留",
    cols.foundDate || "发现日期",
    cols.assignee || "负责人",
    cols.status || "当前状态",
    cols.fixVersion || "修复版本",
    cols.remarks || "备注",
    cols.devFeedback || "开发反馈",
    cols.planeUrl || "Plane链接",
  ];

  // Fetch comments in small concurrent batches when requested (capped to keep exports responsive)
  const commentsByIssueId = new Map();
  if (includeComments && issues.length <= 300) {
    const concurrency = 6;
    for (let i = 0; i < issues.length; i += concurrency) {
      const batch = issues.slice(i, i + concurrency);
      await Promise.all(
        batch.map(async (issue) => {
          try {
            const comments = await planeClient.listWorkItemComments(issue.id);
            const texts = comments
              .map((c) => stripHtml(c.comment_html || c.comment_stripped || ""))
              .filter(Boolean);
            if (texts.length > 0) {
              commentsByIssueId.set(issue.id, texts.join("\n---\n"));
            }
          } catch {
            // Skip comments if endpoint fails for a specific item
          }
        }),
      );
    }
  }

  const projectIdentifier = planeClient.cache.project?.identifier || "PLANE";
  const rows = [];

  for (const issue of issues) {
    const bugKey =
      issue.external_id ||
      (issue.sequence_id ? `${projectIdentifier}-${issue.sequence_id}` : String(issue.id).slice(0, 8));

    const rawTitle = String(issue.name || "");
    const cleanTitle = rawTitle.replace(new RegExp(`^\\[${bugKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]\\s*`, "i"), "");

    const labelNames = resolveLabelNames(issue.labels, planeClient.cache.labels);
    let foundVersion = "";
    let fixVersion = "";
    let isLegacy = "";
    const moduleLabels = [];

    for (const name of labelNames) {
      if (name.startsWith("发现:")) {
        foundVersion = name.slice(3);
      } else if (name.startsWith("修复:")) {
        fixVersion = name.slice(3);
      } else if (name === "上期遗留") {
        isLegacy = "是";
      } else {
        moduleLabels.push(name);
      }
    }

    const stateObj =
      (issue.state && typeof issue.state === "object" ? issue.state : null) ||
      planeClient.findStateById(issue.state || issue.state_id);
    const stateName = stateObj?.name || "";
    const statusText = reverseStateMap[stateName] || stateName;

    const severityText = reversePriorityMap[issue.priority] || issue.priority || "";
    const assigneesText = Array.isArray(issue.assignees)
      ? issue.assignees
          .map((a) => resolveMemberName(a, planeClient.cache.members))
          .filter(Boolean)
          .join(", ")
      : "";

    const remarksText = stripHtml(issue.description_html || issue.description_stripped || "");
    const feedbackText = commentsByIssueId.get(issue.id) || "";
    const planeUrl = planeClient.buildIssueWebUrl(issue);

    const typeId = typeof issue.type === "object" ? issue.type?.id : (issue.type_id || issue.type);
    const typeName =
      (typeof issue.type === "object" ? issue.type?.name : "") ||
      planeClient.findWorkItemTypeById(typeId)?.name ||
      "";

    rows.push([
      bugKey,
      cleanTitle,
      typeName,
      moduleLabels.join(", "),
      severityText,
      foundVersion,
      isLegacy,
      issue.start_date || "",
      assigneesText,
      statusText,
      fixVersion,
      remarksText,
      feedbackText,
      planeUrl,
    ]);
  }

  return {
    count: rows.length,
    buffer: buildXlsxBuffer(headers, rows, { sheetName: "BUG列表" }),
  };
}
