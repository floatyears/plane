/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { AddOutline, CloseOutline, DownloadOutline, MinusOutline } from "@makeplane/propel/icons";
import { convertBytesToSize } from "@plane/utils";
import { useProTranslation } from "../../i18n";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;

type TProAttachmentImagePreviewModalProps = {
  isOpen: boolean;
  onClose: () => void;
  imageURL: string;
  fileName: string;
  fileSize?: number;
};

export function ProAttachmentImagePreviewModal(props: TProAttachmentImagePreviewModalProps) {
  const { isOpen, onClose, imageURL, fileName, fileSize } = props;
  const { pt } = useProTranslation();
  const [zoom, setZoom] = useState(1);

  const handleClose = useCallback(() => {
    setZoom(1);
    onClose();
  }, [onClose]);

  const handleZoomIn = useCallback(() => {
    setZoom((prev) => Math.min(MAX_ZOOM, Number((prev + ZOOM_STEP).toFixed(2))));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((prev) => Math.max(MIN_ZOOM, Number((prev - ZOOM_STEP).toFixed(2))));
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        handleClose();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === "-") {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === "0") {
        e.preventDefault();
        setZoom(1);
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [isOpen, handleClose, handleZoomIn, handleZoomOut]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={fileName || pt("attachment_preview.preview")}
      className="fixed inset-0 z-50 flex flex-col bg-black/85 backdrop-blur-[2px]"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      {/* Top bar */}
      <div className="flex shrink-0 items-center justify-between gap-4 px-5 py-3 text-white">
        <div className="flex min-w-0 items-center gap-2.5 text-body-xs-medium">
          <span className="truncate">{fileName}</span>
          {typeof fileSize === "number" && (
            <span className="shrink-0 text-white/65">{convertBytesToSize(fileSize)}</span>
          )}
        </div>
        <IconButton
          type="button"
          variant="secondary"
          size="sm"
          aria-label={pt("attachment_preview.close")}
          icon={<Icon icon={CloseOutline} />}
          onClick={handleClose}
        />
      </div>

      {/* Centered image viewport */}
      <div
        role="presentation"
        className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-6"
        onClick={(e) => {
          if (e.target === e.currentTarget) handleClose();
        }}
      >
        <img
          src={imageURL}
          alt={fileName}
          className="max-h-[80vh] max-w-[90vw] rounded-md object-contain shadow-2xl transition-transform duration-150"
          style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
        />
      </div>

      {/* Bottom controls toolbar */}
      <div className="flex shrink-0 items-center justify-center pb-6">
        <div className="flex items-center gap-1 rounded-lg border border-subtle bg-surface-1 px-2 py-1 shadow-raised-200">
          <IconButton
            type="button"
            variant="ghost"
            size="sm"
            disabled={zoom <= MIN_ZOOM}
            aria-label={pt("attachment_preview.zoom_out")}
            icon={<Icon icon={MinusOutline} />}
            onClick={handleZoomOut}
          />
          <button
            type="button"
            aria-label={pt("attachment_preview.reset_zoom")}
            className="min-w-12 rounded px-1.5 py-0.5 text-center text-body-xs-medium text-secondary tabular-nums hover:bg-surface-2"
            onClick={() => setZoom(1)}
          >
            {Math.round(zoom * 100)}%
          </button>
          <IconButton
            type="button"
            variant="ghost"
            size="sm"
            disabled={zoom >= MAX_ZOOM}
            aria-label={pt("attachment_preview.zoom_in")}
            icon={<Icon icon={AddOutline} />}
            onClick={handleZoomIn}
          />
          <span className="mx-1 h-4 w-px bg-subtle-1" />
          <IconButton
            type="button"
            variant="ghost"
            size="sm"
            aria-label={pt("attachment_preview.download")}
            icon={<Icon icon={DownloadOutline} />}
            onClick={() => window.open(imageURL, "_blank", "noopener,noreferrer")}
          />
        </div>
      </div>
    </div>,
    document.body
  );
}
