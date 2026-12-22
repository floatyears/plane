import path from "node:path";
import zlib from "node:zlib";

function readZipEntries(buffer, { skipMedia = false } = {}) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error("Invalid .xlsx file: ZIP end-of-central-directory record not found");
  }

  const cdEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const entries = new Map();

  let offset = cdOffset;
  for (let i = 0; i < cdEntries; i += 1) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error("Invalid .xlsx file: corrupt central directory header");
    }
    const compression = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString("utf8", offset + 46, offset + 46 + nameLen).replace(/^\/+/, "");

    offset += 46 + nameLen + extraLen + commentLen;

    if (skipMedia && /^xl\/media\//i.test(name)) {
      entries.set(name, Buffer.alloc(0));
      continue;
    }

    if (buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      continue;
    }
    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = buf.subarray(dataStart, dataStart + compressedSize);

    let data;
    if (compression === 0) {
      data = Buffer.from(rawSlice);
    } else if (compression === 8) {
      data = zlib.inflateRawSync(rawSlice);
    } else {
      continue;
    }
    entries.set(name, data);
  }

  return entries;
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)));
}

function parseAttributes(attrText) {
  const attrs = {};
  const re = /([A-Za-z0-9_:-]+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(attrText)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2]);
  }
  return attrs;
}

function parseRels(xmlText) {
  const map = new Map();
  if (!xmlText) return map;
  const re = /<Relationship\b([^>]*?)\/?\s*>/g;
  let m;
  while ((m = re.exec(xmlText)) !== null) {
    const attrs = parseAttributes(m[1]);
    if (attrs.Id && attrs.Target) {
      map.set(attrs.Id, attrs.Target);
    }
  }
  return map;
}

function resolveZipTarget(baseFile, target) {
  if (target.startsWith("/")) return target.slice(1);
  const baseDir = path.posix.dirname(baseFile);
  return path.posix.normalize(path.posix.join(baseDir, target));
}

function colLettersToIndex(letters) {
  let index = 0;
  for (const ch of letters.toUpperCase()) {
    index = index * 26 + (ch.charCodeAt(0) - 64);
  }
  return index - 1;
}

function parseSharedStrings(xmlText) {
  if (!xmlText) return [];
  const strings = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRe.exec(xmlText)) !== null) {
    const block = m[1];
    const parts = [];
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm;
    while ((tm = tRe.exec(block)) !== null) {
      parts.push(decodeXmlEntities(tm[1]));
    }
    strings.push(parts.join(""));
  }
  return strings;
}

function guessMimeType(filename) {
  const ext = path.posix.extname(filename || "").toLowerCase();
  const map = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
  };
  return map[ext] || "image/png";
}

function parseCellImages(entries) {
  // Tencent Docs & WPS embed in-cell images via xl/cellimages.xml + xl/_rels/cellimages.xml.rels
  const dispImgMap = new Map();
  const xmlBuf = entries.get("xl/cellimages.xml");
  if (!xmlBuf) return dispImgMap;

  const xml = xmlBuf.toString("utf8");
  const relsBuf = entries.get("xl/_rels/cellimages.xml.rels");
  const rels = parseRels(relsBuf ? relsBuf.toString("utf8") : "");

  const picRe = /<xdr:pic\b[\s\S]*?<\/xdr:pic>/g;
  let m;
  while ((m = picRe.exec(xml)) !== null) {
    const picXml = m[0];
    const cNvPr = picXml.match(/<xdr:cNvPr\b([^>]*?)\/?\s*>/);
    const blip = picXml.match(/<a:blip\b([^>]*?)\/?\s*>/);
    if (!cNvPr || !blip) continue;
    const name = parseAttributes(cNvPr[1]).name;
    const embedId = parseAttributes(blip[1])["r:embed"];
    if (!name || !embedId) continue;
    const target = rels.get(embedId);
    if (!target) continue;
    const mediaPath = resolveZipTarget("xl/cellimages.xml", target);
    const imgBuf = entries.get(mediaPath);
    if (imgBuf) {
      dispImgMap.set(name, {
        filename: path.posix.basename(mediaPath),
        mimeType: guessMimeType(mediaPath),
        buffer: imgBuf,
      });
    }
  }
  return dispImgMap;
}

function parseDrawingImages(entries, sheetPath, sheetXml) {
  // Returns Map<`${row1Based}:${col0Based}`, Array<{filename, mimeType, buffer}>>
  const map = new Map();
  const drawingTag = sheetXml.match(/<drawing\b([^>]*?)\/?\s*>/);
  if (!drawingTag) return map;
  const rId = parseAttributes(drawingTag[1])["r:id"];
  if (!rId) return map;

  const sheetRelsPath = path.posix.join(
    path.posix.dirname(sheetPath),
    "_rels",
    `${path.posix.basename(sheetPath)}.rels`,
  );
  const sheetRelsBuf = entries.get(sheetRelsPath);
  if (!sheetRelsBuf) return map;
  const sheetRels = parseRels(sheetRelsBuf.toString("utf8"));
  const drawingTarget = sheetRels.get(rId);
  if (!drawingTarget) return map;

  const drawingPath = resolveZipTarget(sheetPath, drawingTarget);
  const drawingBuf = entries.get(drawingPath);
  if (!drawingBuf) return map;

  const drawingRelsPath = path.posix.join(
    path.posix.dirname(drawingPath),
    "_rels",
    `${path.posix.basename(drawingPath)}.rels`,
  );
  const drawingRelsBuf = entries.get(drawingRelsPath);
  const drawingRels = parseRels(drawingRelsBuf ? drawingRelsBuf.toString("utf8") : "");

  const drawingXml = drawingBuf.toString("utf8");
  const anchorRe = /<xdr:(?:twoCellAnchor|oneCellAnchor)\b[^>]*>([\s\S]*?)<\/xdr:(?:twoCellAnchor|oneCellAnchor)>/g;
  let m;
  while ((m = anchorRe.exec(drawingXml)) !== null) {
    const block = m[1];
    const fromBlock = block.match(/<xdr:from>([\s\S]*?)<\/xdr:from>/);
    const blip = block.match(/<a:blip\b([^>]*?)\/?\s*>/);
    if (!fromBlock || !blip) continue;
    const colMatch = fromBlock[1].match(/<xdr:col>(\d+)<\/xdr:col>/);
    const rowMatch = fromBlock[1].match(/<xdr:row>(\d+)<\/xdr:row>/);
    if (!colMatch || !rowMatch) continue;

    const col0 = Number.parseInt(colMatch[1], 10);
    const row1 = Number.parseInt(rowMatch[1], 10) + 1;
    const embedId = parseAttributes(blip[1])["r:embed"];
    const target = drawingRels.get(embedId);
    if (!target) continue;
    const mediaPath = resolveZipTarget(drawingPath, target);
    const imgBuf = entries.get(mediaPath);
    if (!imgBuf) continue;

    const key = `${row1}:${col0}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push({
      filename: path.posix.basename(mediaPath),
      mimeType: guessMimeType(mediaPath),
      buffer: imgBuf,
    });
  }
  return map;
}

function excelSerialToDate(serial) {
  const num = Number(serial);
  if (!Number.isFinite(num) || num < 20000 || num > 80000) return "";
  const utcDays = Math.floor(num - 25569);
  const d = new Date(utcDays * 86400 * 1000);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

function formatDateText(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^\d{5}(\.\d+)?$/.test(s)) return excelSerialToDate(s);
  const m = s.match(/(\d{4})[./-](\d{1,2})[./-](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : "";
}

function parseWorksheetCore(xlsxBuffer, { sheetName = "", skipMedia = false } = {}) {
  const entries = readZipEntries(xlsxBuffer, { skipMedia });
  const workbookBuf = entries.get("xl/workbook.xml");
  const workbookRelsBuf = entries.get("xl/_rels/workbook.xml.rels");
  if (!workbookBuf || !workbookRelsBuf) {
    throw new Error("Invalid .xlsx file: missing workbook.xml");
  }

  const workbookXml = workbookBuf.toString("utf8");
  const workbookRels = parseRels(workbookRelsBuf.toString("utf8"));
  const sheets = [];
  const sheetRe = /<sheet\b([^>]*?)\/?\s*>/g;
  let sm;
  while ((sm = sheetRe.exec(workbookXml)) !== null) {
    const attrs = parseAttributes(sm[1]);
    if (attrs["r:id"]) {
      sheets.push({ name: attrs.name || "", rId: attrs["r:id"] });
    }
  }
  if (sheets.length === 0) {
    throw new Error("Invalid .xlsx file: no worksheets found");
  }

  const chosen = (sheetName && sheets.find((s) => s.name === sheetName)) || sheets[0];
  const sheetTarget = workbookRels.get(chosen.rId);
  if (!sheetTarget) {
    throw new Error(`Worksheet relationship ${chosen.rId} not found`);
  }
  const sheetPath = resolveZipTarget("xl/workbook.xml", sheetTarget);
  const sheetBuf = entries.get(sheetPath);
  if (!sheetBuf) {
    throw new Error(`Worksheet XML not found at ${sheetPath}`);
  }
  const sheetXml = sheetBuf.toString("utf8");
  const sharedStrings = parseSharedStrings(entries.get("xl/sharedStrings.xml")?.toString("utf8"));
  const dispImgMap = parseCellImages(entries);
  const drawingImages = parseDrawingImages(entries, sheetPath, sheetXml);

  const rows = [];
  const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRe.exec(sheetXml)) !== null) {
    const rowAttrs = parseAttributes(rm[1]);
    const rowIndex = Number.parseInt(rowAttrs.r || String(rows.length + 1), 10);
    const cells = new Map();
    const cellRe = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    while ((cm = cellRe.exec(rm[2])) !== null) {
      const cellAttrs = parseAttributes(cm[1]);
      const cellBody = cm[2] || "";
      const ref = cellAttrs.r || "";
      const colMatch = ref.match(/^([A-Z]+)/i);
      if (!colMatch) continue;
      const colIdx = colLettersToIndex(colMatch[1]);
      const cellType = cellAttrs.t || "";

      const fMatch = cellBody.match(/<f\b[^>]*>([\s\S]*?)<\/f>/);
      const formula = fMatch ? decodeXmlEntities(fMatch[1]) : "";
      const vMatch = cellBody.match(/<v>([\s\S]*?)<\/v>/);
      const isMatch = cellBody.match(/<is>([\s\S]*?)<\/is>/);

      let value = "";
      if (cellType === "s" && vMatch) {
        value = sharedStrings[Number.parseInt(vMatch[1], 10)] ?? "";
      } else if (cellType === "inlineStr" && isMatch) {
        const parts = [];
        const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tm;
        while ((tm = tRe.exec(isMatch[1])) !== null) {
          parts.push(decodeXmlEntities(tm[1]));
        }
        value = parts.join("");
      } else if (vMatch) {
        value = decodeXmlEntities(vMatch[1]);
      }

      const cellImages = [];
      const seenDispIds = new Set();
      const dispRe = /DISPIMG\(\s*"([^"]+)"/gi;
      let dm;
      for (const source of [formula, value]) {
        dispRe.lastIndex = 0;
        while ((dm = dispRe.exec(source)) !== null) {
          if (seenDispIds.has(dm[1])) continue;
          seenDispIds.add(dm[1]);
          const img = dispImgMap.get(dm[1]);
          if (img) cellImages.push({ ...img, externalId: dm[1] });
        }
      }
      const floated = drawingImages.get(`${rowIndex}:${colIdx}`) || [];
      for (const img of floated) {
        cellImages.push(img);
      }

      cells.set(colIdx, {
        text: value.startsWith("=DISPIMG(") ? "" : value.trim(),
        images: cellImages,
      });
    }
    rows.push({ rowIndex, cells });
  }

  return { sheets: sheets.map((s) => s.name), chosenSheet: chosen.name, rows, drawingImages };
}

export function inspectXlsxStructure(xlsxBuffer, { sheetName = "" } = {}) {
  const { sheets, chosenSheet, rows, drawingImages } = parseWorksheetCore(xlsxBuffer, {
    sheetName,
    skipMedia: true,
  });

  if (rows.length === 0) {
    return { sheets, chosenSheet, headers: [], totalDataRows: 0, columns: [] };
  }

  const headerRow = rows[0];
  const headerEntries = [];
  for (const [colIdx, cell] of [...headerRow.cells.entries()].sort((a, b) => a[0] - b[0])) {
    if (cell.text) {
      headerEntries.push({ colIdx, header: cell.text });
    }
  }

  const dataRows = rows.slice(1);
  const columns = headerEntries.map(({ colIdx, header }) => {
    const samples = [];
    let imageCount = 0;
    for (const row of dataRows) {
      const cell = row.cells.get(colIdx);
      const drawingFallback = drawingImages.get(`${row.rowIndex}:${colIdx}`) || [];
      const imgs = cell?.images?.length ? cell.images : drawingFallback;
      imageCount += imgs.length;
      const text = cell?.text || "";
      if (text && samples.length < 3) {
        samples.push(text.length > 60 ? `${text.slice(0, 60)}…` : text);
      }
    }
    return { header, samples, imageCount };
  });

  return {
    sheets,
    chosenSheet,
    headers: headerEntries.map((h) => h.header),
    totalDataRows: dataRows.length,
    columns,
  };
}

export function parseXlsxBugRecords(xlsxBuffer, mapping, { sheetName = "" } = {}) {
  const { rows, drawingImages } = parseWorksheetCore(xlsxBuffer, { sheetName, skipMedia: false });

  if (rows.length < 2) return [];

  const headerRow = rows[0];
  const headerByColIdx = new Map();
  for (const [colIdx, cell] of headerRow.cells.entries()) {
    if (cell.text) headerByColIdx.set(colIdx, cell.text);
  }

  const cols = mapping.columns;
  const records = [];
  for (const row of rows.slice(1)) {
    const textByHeader = {};
    const imagesByHeader = {};
    for (const [colIdx, header] of headerByColIdx.entries()) {
      const cell = row.cells.get(colIdx);
      const drawingFallback = drawingImages.get(`${row.rowIndex}:${colIdx}`) || [];
      textByHeader[header] = cell?.text || "";
      imagesByHeader[header] = cell?.images?.length ? cell.images : drawingFallback;
    }

    const getText = (logicalKey) => {
      const colName = cols[logicalKey];
      return colName ? String(textByHeader[colName] || "").trim() : "";
    };
    const getImages = (logicalKey) => {
      const colName = cols[logicalKey];
      return colName ? imagesByHeader[colName] || [] : [];
    };

    const bugKey = getText("bugKey");
    const rawTitle = getText("title");
    const remarks = getText("remarks");
    const devFeedback = getText("devFeedback");
    const screenshots = getImages("screenshots");
    const devScreenshots = getImages("devScreenshots");

    const titleIsJustKey = Boolean(
      (cols.title && cols.bugKey && cols.title === cols.bugKey) ||
      (rawTitle && bugKey && rawTitle === bugKey),
    );
    const meaningfulTitle = titleIsJustKey ? "" : rawTitle;

    const hasContent = Boolean(
      meaningfulTitle || remarks || devFeedback || screenshots.length > 0 || devScreenshots.length > 0,
    );
    if (!hasContent) continue;

    const fallbackTitleFromRemarks = remarks ? remarks.split(/\r?\n/)[0].trim().slice(0, 80) : "";
    const resolvedTitle = meaningfulTitle || fallbackTitleFromRemarks || bugKey || `XLSX-ROW-${row.rowIndex}`;

    records.push({
      sheetRecordId: null,
      bugKey: bugKey || `XLSX-ROW-${row.rowIndex}`,
      title: resolvedTitle,
      workItemType: getText("workItemType"),
      module: getText("module"),
      severity: getText("severity"),
      foundVersion: getText("foundVersion"),
      isLegacy: getText("isLegacy"),
      foundDate: formatDateText(getText("foundDate")),
      assignee: getText("assignee"),
      status: getText("status"),
      fixVersion: getText("fixVersion"),
      remarks,
      devFeedback,
      relatesTo: getText("relatesTo"),
      blocking: getText("blocking"),
      blockedBy: getText("blockedBy"),
      duplicate: getText("duplicate"),
      parent: getText("parent"),
      screenshots,
      devScreenshots,
      raw: textByHeader,
    });
  }

  return records;
}
