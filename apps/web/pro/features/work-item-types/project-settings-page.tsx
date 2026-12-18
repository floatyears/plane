/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
import { AddOutline, DeleteOutline, EditOutline, EpicOutline } from "@makeplane/propel/icons";
import { Badge } from "@makeplane/propel/components/badge";
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Switch } from "@makeplane/propel/components/switch";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { setPromiseToast, setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { NotAuthorizedView } from "@/components/auth-screens/not-authorized-view";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { PageHead } from "@/components/core/page-title";
import { SettingsBoxedControlItem } from "@/components/settings/boxed-control-item";
import { SettingsContentWrapper } from "@/components/settings/content-wrapper";
import { SettingsHeading } from "@/components/settings/heading";
import { SettingsPageHeader } from "@/components/settings/page-header";
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
import { useIssueType } from "../../hooks/use-issue-type";
import { useProTranslation } from "../../i18n";
import type { TProjectWorkItemType, TProjectWorkItemTypePayload } from "../../types";
import { buildProProjectPatch, isProjectIssueTypeEnabled } from "../../types";
import { WorkItemTypeModal } from "./work-item-type-modal";

function FeaturesWorkItemTypesSettingsPage() {
  const { workspaceSlug, projectId } = useParams();
  const { pt } = useProTranslation();
  const { workspaceUserInfo, allowPermissions } = useUserPermissions();
  const { currentProjectDetails, updateProject } = useProject();
  const {
    getProjectWorkItemTypes,
    fetchProjectWorkItemTypes,
    createProjectWorkItemType,
    updateProjectWorkItemType,
    deleteProjectWorkItemType,
  } = useIssueType();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingType, setEditingType] = useState<TProjectWorkItemType | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const canPerformProjectAdminActions = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.PROJECT);
  const isEnabled = isProjectIssueTypeEnabled(currentProjectDetails);
  const types = projectId ? getProjectWorkItemTypes(projectId) : [];

  useEffect(() => {
    if (!workspaceSlug || !projectId || !canPerformProjectAdminActions) return;
    void fetchProjectWorkItemTypes(workspaceSlug, projectId).catch(() => undefined);
  }, [workspaceSlug, projectId, canPerformProjectAdminActions, isEnabled, fetchProjectWorkItemTypes]);

  if (workspaceUserInfo && !canPerformProjectAdminActions) {
    return <NotAuthorizedView section="settings" isProjectView className="h-auto" />;
  }

  const pageTitle = currentProjectDetails?.name
    ? `${currentProjectDetails.name} settings - ${pt("work_item_types.short_title")}`
    : undefined;

  const handleToggle = () => {
    if (!workspaceSlug || !projectId || !currentProjectDetails) return;

    const promise = updateProject(
      workspaceSlug,
      projectId,
      buildProProjectPatch({ is_issue_type_enabled: !isEnabled })
    ).then((updated) => {
      void fetchProjectWorkItemTypes(workspaceSlug, projectId).catch(() => undefined);
      return updated;
    });

    setPromiseToast(promise, {
      loading: pt("work_item_types.feature_updating"),
      success: {
        title: pt("work_item_types.feature_updated"),
      },
      error: {
        title: pt("work_item_types.feature_update_failed"),
      },
    });
  };

  const handleModalSubmit = async (payload: TProjectWorkItemTypePayload) => {
    if (!workspaceSlug || !projectId) return;
    try {
      if (editingType) {
        await updateProjectWorkItemType(workspaceSlug, projectId, editingType.id, payload);
        setToast({ type: "success", title: pt("work_item_types.updated_success") });
      } else {
        await createProjectWorkItemType(workspaceSlug, projectId, payload);
        setToast({ type: "success", title: pt("work_item_types.created_success") });
      }
    } catch (error) {
      setToast({ type: "error", title: pt("work_item_types.action_error") });
      throw error;
    }
  };

  const handleDelete = async (typeId: string) => {
    if (!workspaceSlug || !projectId) return;
    setDeletingId(typeId);
    try {
      await deleteProjectWorkItemType(workspaceSlug, projectId, typeId);
      setToast({ type: "success", title: pt("work_item_types.deleted_success") });
    } catch {
      setToast({ type: "error", title: pt("work_item_types.action_error") });
    } finally {
      setDeletingId(null);
    }
  };

  const header = (
    <SettingsPageHeader
      leftItem={
        <div className="flex items-center gap-2">
          <Breadcrumbs>
            <Breadcrumbs.Item
              component={
                <BreadcrumbLink
                  label={pt("work_item_types.short_title")}
                  icon={<EpicOutline className="size-4 text-tertiary" />}
                />
              }
            />
          </Breadcrumbs>
        </div>
      }
    />
  );

  return (
    <>
      <WorkItemTypeModal
        isOpen={isModalOpen}
        editingType={editingType}
        onClose={() => {
          setIsModalOpen(false);
          setEditingType(null);
        }}
        onSubmit={handleModalSubmit}
      />

      <SettingsContentWrapper header={header}>
        <PageHead title={pageTitle} />
        <section className="flex w-full flex-col gap-7">
          <SettingsHeading
            title={pt("work_item_types.title")}
            description={pt("work_item_types.description")}
            control={
              isEnabled ? (
                <Button
                  variant="primary"
                  size="sm"
                  stretch="auto"
                  type="button"
                  icon={<Icon icon={AddOutline} />}
                  label={pt("work_item_types.add_type")}
                  onClick={() => {
                    setEditingType(null);
                    setIsModalOpen(true);
                  }}
                />
              ) : undefined
            }
          />

          <SettingsBoxedControlItem
            title={pt("work_item_types.toggle_title")}
            titleAccessory={<Badge variant="brand" size="xs" label={pt("pro.badge")} />}
            description={pt("work_item_types.toggle_description")}
            control={
              <Switch
                size="sm"
                checked={isEnabled}
                onCheckedChange={handleToggle}
                aria-label={pt("work_item_types.toggle_title")}
              />
            }
          />

          {isEnabled && (
            <div className="flex flex-col gap-2">
              {types.length === 0 ? (
                <div className="rounded-lg border border-subtle bg-layer-2 p-6 text-center text-body-xs-regular text-tertiary">
                  {pt("work_item_types.empty")}
                </div>
              ) : (
                types.map((item) => {
                  const dotColor = typeof item.logo_props?.color === "string" ? item.logo_props.color : "#3b82f6";
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-4 rounded-lg border border-subtle bg-layer-2 px-4 py-3"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          className="mt-1.5 size-3 shrink-0 rounded-full"
                          style={{ backgroundColor: dotColor }}
                        />
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-body-sm-medium text-primary">{item.name}</span>
                            {item.is_epic && (
                              <Badge variant="brand" size="xs" label={pt("work_item_types.badge_epic")} />
                            )}
                            {item.is_default && (
                              <Badge variant="neutral" size="xs" label={pt("work_item_types.badge_default")} />
                            )}
                          </div>
                          {item.description && (
                            <p className="text-caption-md-regular text-tertiary">{item.description}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-caption-md-regular text-tertiary">
                          {item.issue_count} {pt("work_item_types.items_count_suffix")}
                        </span>
                        <IconButton
                          variant="ghost"
                          size="sm"
                          aria-label={pt("time_tracking.edit")}
                          icon={<Icon icon={EditOutline} />}
                          onClick={() => {
                            setEditingType(item);
                            setIsModalOpen(true);
                          }}
                        />
                        <IconButton
                          variant="ghost"
                          size="sm"
                          disabled={deletingId === item.id}
                          aria-label={pt("time_tracking.delete")}
                          icon={<Icon icon={DeleteOutline} />}
                          onClick={() => {
                            void handleDelete(item.id);
                          }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>
      </SettingsContentWrapper>
    </>
  );
}

export default observer(FeaturesWorkItemTypesSettingsPage);
