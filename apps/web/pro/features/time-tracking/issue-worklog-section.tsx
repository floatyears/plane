/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { AddOutline, DeleteOutline, EditOutline, TimeTrackingOutline } from "@makeplane/propel/icons";
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { calculateTimeAgo } from "@plane/utils";
import { IssueDetailSidebarGroup } from "@/components/issues/issue-detail/sidebar-group";
import { useMember } from "@/hooks/store/use-member";
import { useProject } from "@/hooks/store/use-project";
import { useUser, useUserPermissions } from "@/hooks/store/user";
import { useWorklog } from "../../hooks";
import { useProTranslation } from "../../i18n";
import type { TIssueWorklog, TIssueWorklogPayload } from "../../types";
import { isProjectTimeTrackingEnabled } from "../../types";
import { formatDuration } from "../../utils/duration";
import { WorklogModal } from "./worklog-modal";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  disabled: boolean;
};

export const IssueWorklogSection = observer(function IssueWorklogSection(props: Props) {
  const { workspaceSlug, projectId, issueId, disabled } = props;
  const { pt } = useProTranslation();
  const { getProjectById } = useProject();
  const { getUserDetails } = useMember();
  const { data: currentUser } = useUser();
  const { allowPermissions } = useUserPermissions();
  const {
    getIssueWorklogs,
    getIssueTotalDuration,
    isLoadingIssueWorklogs,
    fetchIssueWorklogs,
    createIssueWorklog,
    updateIssueWorklog,
    deleteIssueWorklog,
  } = useWorklog();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingWorklog, setEditingWorklog] = useState<TIssueWorklog | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const project = getProjectById(projectId);
  const isEnabled = isProjectTimeTrackingEnabled(project);

  useEffect(() => {
    if (!isEnabled || !workspaceSlug || !projectId || !issueId) return;
    void fetchIssueWorklogs(workspaceSlug, projectId, issueId).catch(() => undefined);
  }, [isEnabled, workspaceSlug, projectId, issueId, fetchIssueWorklogs]);

  if (!isEnabled) return null;

  const worklogs = getIssueWorklogs(issueId);
  const totalDuration = getIssueTotalDuration(issueId);
  const isLoading = isLoadingIssueWorklogs(issueId);

  const canLogTime =
    !disabled &&
    allowPermissions([EUserPermissions.ADMIN, EUserPermissions.MEMBER], EUserPermissionsLevel.PROJECT, workspaceSlug, projectId);
  const isProjectAdmin = allowPermissions(
    [EUserPermissions.ADMIN],
    EUserPermissionsLevel.PROJECT,
    workspaceSlug,
    projectId
  );

  const handleOpenCreate = () => {
    setEditingWorklog(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (entry: TIssueWorklog) => {
    setEditingWorklog(entry);
    setIsModalOpen(true);
  };

  const handleModalSubmit = async (payload: TIssueWorklogPayload) => {
    try {
      if (editingWorklog) {
        await updateIssueWorklog(workspaceSlug, projectId, issueId, editingWorklog.id, payload);
        setToast({
          type: "success",
          title: pt("time_tracking.updated_success"),
        });
      } else {
        await createIssueWorklog(workspaceSlug, projectId, issueId, payload);
        setToast({
          type: "success",
          title: pt("time_tracking.created_success"),
        });
      }
    } catch (error) {
      setToast({
        type: "error",
        title: pt("time_tracking.action_error"),
      });
      throw error;
    }
  };

  const handleDelete = async (worklogId: string) => {
    setDeletingId(worklogId);
    try {
      await deleteIssueWorklog(workspaceSlug, projectId, issueId, worklogId);
      setToast({
        type: "success",
        title: pt("time_tracking.deleted_success"),
      });
    } catch {
      setToast({
        type: "error",
        title: pt("time_tracking.action_error"),
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <>
      <WorklogModal
        isOpen={isModalOpen}
        worklog={editingWorklog}
        onClose={() => {
          setIsModalOpen(false);
          setEditingWorklog(null);
        }}
        onSubmit={handleModalSubmit}
      />

      <div className="w-full border-t border-subtle" />

      <IssueDetailSidebarGroup label={pt("time_tracking.title")}>
        <div className="flex items-center justify-between gap-2 rounded-md border border-subtle bg-surface-2 px-3 py-2">
          <div className="flex items-center gap-2 text-body-xs-medium text-secondary">
            <TimeTrackingOutline className="size-4 shrink-0 text-tertiary" />
            <span>{pt("time_tracking.logged_total")}</span>
          </div>
          <span className="text-body-xs-semibold text-primary">{formatDuration(totalDuration)}</span>
        </div>

        {worklogs.length === 0 ? (
          !isLoading && <p className="px-1 text-caption-md-regular text-tertiary">{pt("time_tracking.no_worklogs")}</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {worklogs.map((entry) => {
              const member = entry.logged_by_detail ?? (entry.logged_by ? getUserDetails(entry.logged_by) : undefined);
              const authorName =
                member?.display_name ||
                [member?.first_name, member?.last_name].filter(Boolean).join(" ") ||
                pt("time_tracking.unknown_user");
              const canModifyEntry =
                canLogTime &&
                (isProjectAdmin ||
                  (currentUser?.id !== undefined &&
                    (entry.logged_by === currentUser.id || entry.created_by === currentUser.id)));

              return (
                <div
                  key={entry.id}
                  className="group flex flex-col gap-1 rounded-md border border-subtle bg-layer-1 px-2.5 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="shrink-0 rounded-sm bg-layer-2 px-1.5 py-0.5 text-caption-sm-semibold text-primary">
                        {formatDuration(entry.duration)}
                      </span>
                      <span className="truncate text-caption-md-medium text-secondary">{authorName}</span>
                    </div>
                    {canModifyEntry && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        <IconButton
                          variant="ghost"
                          size="xs"
                          aria-label={pt("time_tracking.edit")}
                          icon={<Icon icon={EditOutline} size="sm" />}
                          onClick={() => handleOpenEdit(entry)}
                        />
                        <IconButton
                          variant="ghost"
                          size="xs"
                          disabled={deletingId === entry.id}
                          aria-label={pt("time_tracking.delete")}
                          icon={<Icon icon={DeleteOutline} size="sm" />}
                          onClick={() => {
                            void handleDelete(entry.id);
                          }}
                        />
                      </div>
                    )}
                  </div>
                  {entry.description && (
                    <p className="break-words text-caption-md-regular text-tertiary">{entry.description}</p>
                  )}
                  <span className="text-caption-sm-regular text-placeholder">
                    {calculateTimeAgo(entry.logged_at || entry.created_at)}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {canLogTime && (
          <div className="pt-1">
            <Button
              variant="secondary"
              size="sm"
              stretch="auto"
              type="button"
              icon={<Icon icon={AddOutline} />}
              label={pt("time_tracking.log_time")}
              onClick={handleOpenCreate}
            />
          </div>
        )}
      </IssueDetailSidebarGroup>
    </>
  );
});
