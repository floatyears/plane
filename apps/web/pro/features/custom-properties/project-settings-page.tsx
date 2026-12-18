/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
import { AddOutline, DeleteOutline, EditOutline, ListOutline } from "@makeplane/propel/icons";
import { Badge } from "@makeplane/propel/components/badge";
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Switch } from "@makeplane/propel/components/switch";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { NotAuthorizedView } from "@/components/auth-screens/not-authorized-view";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { PageHead } from "@/components/core/page-title";
import { SettingsContentWrapper } from "@/components/settings/content-wrapper";
import { SettingsHeading } from "@/components/settings/heading";
import { SettingsPageHeader } from "@/components/settings/page-header";
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
import { useCustomProperty } from "../../hooks/use-custom-property";
import { useProTranslation } from "../../i18n";
import type { TIssuePropertyDefinition, TIssuePropertyDefinitionPayload } from "../../types";
import { CustomPropertyModal } from "./property-definition-modal";

function ProjectCustomPropertiesSettingsPage() {
  const { workspaceSlug, projectId } = useParams();
  const { pt } = useProTranslation();
  const { workspaceUserInfo, allowPermissions } = useUserPermissions();
  const { currentProjectDetails } = useProject();
  const {
    getProjectDefinitions,
    fetchProjectDefinitions,
    createProjectDefinition,
    updateProjectDefinition,
    deleteProjectDefinition,
  } = useCustomProperty();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState<TIssuePropertyDefinition | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const canPerformProjectAdminActions = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.PROJECT);
  const definitions = projectId ? getProjectDefinitions(projectId) : [];

  useEffect(() => {
    if (!workspaceSlug || !projectId || !canPerformProjectAdminActions) return;
    void fetchProjectDefinitions(workspaceSlug, projectId, true).catch(() => undefined);
  }, [workspaceSlug, projectId, canPerformProjectAdminActions, fetchProjectDefinitions]);

  if (workspaceUserInfo && !canPerformProjectAdminActions) {
    return <NotAuthorizedView section="settings" isProjectView className="h-auto" />;
  }

  const pageTitle = currentProjectDetails?.name
    ? `${currentProjectDetails.name} settings - ${pt("custom_properties.short_title")}`
    : undefined;

  const handleModalSubmit = async (payload: TIssuePropertyDefinitionPayload) => {
    if (!workspaceSlug || !projectId) return;
    try {
      if (editingProperty) {
        await updateProjectDefinition(workspaceSlug, projectId, editingProperty.id, payload);
        setToast({ type: "success", title: pt("custom_properties.updated_success") });
      } else {
        await createProjectDefinition(workspaceSlug, projectId, payload);
        setToast({ type: "success", title: pt("custom_properties.created_success") });
      }
    } catch (error) {
      setToast({ type: "error", title: pt("custom_properties.action_error") });
      throw error;
    }
  };

  const handleToggleActive = async (definition: TIssuePropertyDefinition) => {
    if (!workspaceSlug || !projectId) return;
    try {
      await updateProjectDefinition(workspaceSlug, projectId, definition.id, { is_active: !definition.is_active });
      setToast({ type: "success", title: pt("custom_properties.updated_success") });
    } catch {
      setToast({ type: "error", title: pt("custom_properties.action_error") });
    }
  };

  const handleDelete = async (propertyId: string) => {
    if (!workspaceSlug || !projectId) return;
    setDeletingId(propertyId);
    try {
      await deleteProjectDefinition(workspaceSlug, projectId, propertyId);
      setToast({ type: "success", title: pt("custom_properties.deleted_success") });
    } catch {
      setToast({ type: "error", title: pt("custom_properties.action_error") });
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
                  label={pt("custom_properties.short_title")}
                  icon={<ListOutline className="size-4 text-tertiary" />}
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
      <CustomPropertyModal
        isOpen={isModalOpen}
        editingProperty={editingProperty}
        onClose={() => {
          setIsModalOpen(false);
          setEditingProperty(null);
        }}
        onSubmit={handleModalSubmit}
      />

      <SettingsContentWrapper header={header}>
        <PageHead title={pageTitle} />
        <section className="flex w-full flex-col gap-7">
          <SettingsHeading
            title={pt("custom_properties.title")}
            description={pt("custom_properties.description")}
            control={
              <Button
                variant="primary"
                size="sm"
                stretch="auto"
                type="button"
                icon={<Icon icon={AddOutline} />}
                label={pt("custom_properties.add_property")}
                onClick={() => {
                  setEditingProperty(null);
                  setIsModalOpen(true);
                }}
              />
            }
          />

          {definitions.length === 0 ? (
            <div className="rounded-lg border border-subtle bg-layer-2 p-8 text-center text-body-xs-regular text-tertiary">
              {pt("custom_properties.empty")}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {definitions.map((definition) => (
                <div
                  key={definition.id}
                  className="flex items-center justify-between gap-4 rounded-lg border border-subtle bg-layer-2 px-4 py-3"
                >
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-body-sm-medium text-primary">{definition.name}</span>
                      <Badge variant="neutral" size="xs" label={definition.property_type} />
                      {definition.is_required && (
                        <Badge variant="brand" size="xs" label={pt("custom_properties.required_badge")} />
                      )}
                    </div>
                    {definition.description && (
                      <p className="text-caption-md-regular text-tertiary">{definition.description}</p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Switch
                      size="sm"
                      checked={definition.is_active}
                      onCheckedChange={() => {
                        void handleToggleActive(definition);
                      }}
                      aria-label={definition.name}
                    />
                    <IconButton
                      variant="ghost"
                      size="sm"
                      aria-label={pt("time_tracking.edit")}
                      icon={<Icon icon={EditOutline} />}
                      onClick={() => {
                        setEditingProperty(definition);
                        setIsModalOpen(true);
                      }}
                    />
                    <IconButton
                      variant="ghost"
                      size="sm"
                      disabled={deletingId === definition.id}
                      aria-label={pt("time_tracking.delete")}
                      icon={<Icon icon={DeleteOutline} />}
                      onClick={() => {
                        void handleDelete(definition.id);
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </SettingsContentWrapper>
    </>
  );
}

export default observer(ProjectCustomPropertiesSettingsPage);
