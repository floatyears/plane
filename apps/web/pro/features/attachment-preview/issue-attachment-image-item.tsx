/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { DeleteOutline, DownloadOutline, MoreHorizontalOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@plane/i18n";
import type { TIssueServiceType } from "@plane/types";
import { EIssueServiceType } from "@plane/types";
import { convertBytesToSize, getFileExtension, getFileURL, renderFormattedDate } from "@plane/utils";
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import { getFileIcon } from "@/components/icons";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useMember } from "@/hooks/store/use-member";
import { usePlatformOS } from "@/hooks/use-platform-os";
import { useProTranslation } from "../../i18n";
import { ProAttachmentImagePreviewModal } from "./image-preview-modal";

export type TProIssueAttachmentImageItemProps = {
  attachmentId: string;
  disabled?: boolean;
  issueServiceType?: TIssueServiceType;
};

export const ProIssueAttachmentImageItem = observer(function ProIssueAttachmentImageItem(
  props: TProIssueAttachmentImageItemProps
) {
  const { attachmentId, disabled, issueServiceType = EIssueServiceType.ISSUES } = props;
  const { t } = useTranslation();
  const { pt } = useProTranslation();
  const { isMobile } = usePlatformOS();
  const { getUserDetails } = useMember();
  const {
    attachment: { getAttachmentById },
    toggleDeleteAttachmentModal,
  } = useIssueDetail(issueServiceType);

  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [imageLoadError, setImageLoadError] = useState(false);

  const attachment = attachmentId ? getAttachmentById(attachmentId) : undefined;
  const fileName = attachment?.attributes.name ?? "";
  const fileExtension = getFileExtension(fileName);
  const fileIcon = getFileIcon(fileExtension, 18);
  const fileURL = getFileURL(attachment?.asset_url ?? "");

  if (!attachment || !fileURL) return null;

  const handleDownload = () => {
    window.open(fileURL, "_blank", "noopener,noreferrer");
  };

  const handleOpenPreview = () => {
    if (imageLoadError) {
      handleDownload();
      return;
    }
    setIsPreviewOpen(true);
  };

  return (
    <>
      <ProAttachmentImagePreviewModal
        isOpen={isPreviewOpen}
        onClose={() => setIsPreviewOpen(false)}
        imageURL={fileURL}
        fileName={fileName}
        fileSize={attachment.attributes.size}
      />

      <div
        role="presentation"
        onClick={(e) => {
          e.stopPropagation();
        }}
        className="my-1.5 overflow-hidden rounded-lg border border-subtle bg-surface-1"
      >
        {!imageLoadError && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleOpenPreview();
            }}
            aria-label={`${pt("attachment_preview.preview")}: ${fileName}`}
            className="group/preview relative flex w-full cursor-zoom-in items-center justify-center bg-surface-2/60 p-2 transition-colors hover:bg-surface-2"
          >
            <img
              src={fileURL}
              alt={fileName}
              loading="lazy"
              onError={() => setImageLoadError(true)}
              className="max-h-72 max-w-full rounded object-contain transition-transform duration-150 group-hover/preview:scale-[1.01]"
            />
          </button>
        )}

        <div className="flex h-10 items-center justify-between gap-3 border-t border-subtle pr-2 pl-3 first:border-t-0">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleOpenPreview();
            }}
            className="flex min-w-0 flex-1 items-center gap-3 text-left text-body-xs-regular"
          >
            <div className="flex shrink-0 items-center gap-3">{fileIcon}</div>
            <Tooltip label={fileName} layout="stacked" disabled={isMobile}>
              <p className="truncate font-medium text-secondary">{fileName}</p>
            </Tooltip>
            <span className="flex size-1.5 shrink-0 rounded-full bg-layer-1" />
            <span className="shrink-0 text-placeholder">{convertBytesToSize(attachment.attributes.size)}</span>
          </button>

          <div className="flex shrink-0 items-center gap-3">
            {attachment?.created_by && (
              <Tooltip
                label={`${
                  getUserDetails(attachment?.created_by)?.display_name ?? ""
                } uploaded on ${renderFormattedDate(attachment.updated_at)}`}
                layout="stacked"
                disabled={isMobile}
              >
                <div className="flex items-center justify-center">
                  <ButtonAvatars showTooltip userIds={attachment?.created_by} />
                </div>
              </Tooltip>
            )}

            <div
              role="presentation"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") e.stopPropagation();
              }}
            >
              <Menu>
                <MenuTrigger
                  render={
                    <IconButton
                      variant="ghost"
                      size="sm"
                      aria-label={t("aria_labels.common.more_actions")}
                      icon={<Icon icon={MoreHorizontalOutline} />}
                    />
                  }
                />
                <MenuContent side="bottom" align="end">
                  <MenuItem
                    icon={<Icon icon={DownloadOutline} />}
                    label={pt("attachment_preview.download")}
                    onClick={handleDownload}
                  />
                  {!disabled && (
                    <MenuItem
                      icon={<Icon icon={DeleteOutline} />}
                      label={t("common.actions.delete")}
                      onClick={() => {
                        toggleDeleteAttachmentModal(attachmentId);
                      }}
                    />
                  )}
                </MenuContent>
              </Menu>
            </div>
          </div>
        </div>
      </div>
    </>
  );
});
