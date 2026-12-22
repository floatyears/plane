/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { getFileExtension } from "@plane/utils";

const PREVIEWABLE_IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "avif"]);
const PREVIEWABLE_IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/gif",
  "image/webp",
  "image/bmp",
  "image/avif",
]);

/**
 * Checks whether an attachment is a safe raster image that can be rendered directly inline via `<img>`.
 * Intentionally excludes SVG to avoid active content rendering.
 */
export const isProImageAttachment = (fileName: string, mimeType?: string): boolean => {
  if (mimeType) {
    const normalizedMime = mimeType.split(";")[0]?.trim().toLowerCase();
    if (normalizedMime && PREVIEWABLE_IMAGE_MIME_TYPES.has(normalizedMime)) {
      return true;
    }
  }
  const extension = getFileExtension(fileName.trim()).toLowerCase();
  return PREVIEWABLE_IMAGE_EXTENSIONS.has(extension);
};
