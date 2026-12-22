/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { isProImageAttachment } from "../features/attachment-preview/utils";

describe("pro attachment image preview helpers", () => {
  it("recognizes safe raster image extensions case-insensitively", () => {
    expect(isProImageAttachment("screenshot_1_image116.png")).toBe(true);
    expect(isProImageAttachment("PHOTO.JPEG")).toBe(true);
    expect(isProImageAttachment("banner.jpg")).toBe(true);
    expect(isProImageAttachment("anim.gif")).toBe(true);
    expect(isProImageAttachment("capture.webp")).toBe(true);
    expect(isProImageAttachment("scan.bmp")).toBe(true);
    expect(isProImageAttachment("photo.avif")).toBe(true);
  });

  it("recognizes safe raster image MIME types even without file extension", () => {
    expect(isProImageAttachment("unnamed", "image/png")).toBe(true);
    expect(isProImageAttachment("unnamed", "image/jpeg; charset=binary")).toBe(true);
    expect(isProImageAttachment("unnamed", "IMAGE/WEBP")).toBe(true);
  });

  it("excludes SVG and non-image files", () => {
    expect(isProImageAttachment("diagram.svg")).toBe(false);
    expect(isProImageAttachment("diagram.svg", "image/svg+xml")).toBe(false);
    expect(isProImageAttachment("report.pdf", "application/pdf")).toBe(false);
    expect(isProImageAttachment("archive.zip")).toBe(false);
    expect(isProImageAttachment("notes.txt")).toBe(false);
    expect(isProImageAttachment("")).toBe(false);
  });
});
