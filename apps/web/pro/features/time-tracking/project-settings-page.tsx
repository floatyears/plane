/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router";
import { TimeTrackingOutline } from "@makeplane/propel/icons";
import { Badge } from "@makeplane/propel/components/badge";
import { Switch } from "@makeplane/propel/components/switch";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { setPromiseToast } from "@plane/blocks/toast";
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
import { useWorklog } from "../../hooks";
import { useProTranslation } from "../../i18n";
import { buildProProjectPatch, isProjectTimeTrackingEnabled } from "../../types";
import { formatDuration } from "../../utils/duration";

function FeaturesTimeTrackingSettingsPage() {
  const { workspaceSlug, projectId } = useParams();
  const { pt } = useProTranslation();
  const { workspaceUserInfo, allowPermissions } = useUserPermissions();
  const { currentProjectDetails, updateProject } = useProject();
  const { getProjectSummary, fetchProjectWorklogSummary } = useWorklog();

  const canPerformProjectAdminActions = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.PROJECT);
  const isEnabled = isProjectTimeTrackingEnabled(currentProjectDetails);
  const summary = projectId ? getProjectSummary(projectId) : undefined;

  useEffect(() => {
    if (!workspaceSlug || !projectId || !canPerformProjectAdminActions) return;
    void fetchProjectWorklogSummary(workspaceSlug, projectId).catch(() => undefined);
  }, [workspaceSlug, projectId, canPerformProjectAdminActions, isEnabled, fetchProjectWorklogSummary]);

  if (workspaceUserInfo && !canPerformProjectAdminActions) {
    return <NotAuthorizedView section="settings" isProjectView className="h-auto" />;
  }

  const pageTitle = currentProjectDetails?.name
    ? `${currentProjectDetails.name} settings - ${pt("time_tracking.short_title")}`
    : undefined;

  const handleToggle = () => {
    if (!workspaceSlug || !projectId || !currentProjectDetails) return;

    const promise = updateProject(
      workspaceSlug,
      projectId,
      buildProProjectPatch({ is_time_tracking_enabled: !isEnabled })
    );

    setPromiseToast(promise, {
      loading: pt("time_tracking.feature_updating"),
      success: {
        title: pt("time_tracking.feature_updated"),
      },
      error: {
        title: pt("time_tracking.feature_update_failed"),
      },
    });
  };

  const header = (
    <SettingsPageHeader
      leftItem={
        <div className="flex items-center gap-2">
          <Breadcrumbs>
            <Breadcrumbs.Item
              component={
                <BreadcrumbLink
                  label={pt("time_tracking.short_title")}
                  icon={<TimeTrackingOutline className="size-4 text-tertiary" />}
                />
              }
            />
          </Breadcrumbs>
        </div>
      }
    />
  );

  return (
    <SettingsContentWrapper header={header}>
      <PageHead title={pageTitle} />
      <section className="flex w-full flex-col gap-7">
        <SettingsHeading title={pt("time_tracking.title")} description={pt("time_tracking.description")} />

        <SettingsBoxedControlItem
          title={pt("time_tracking.toggle_title")}
          titleAccessory={<Badge variant="brand" size="xs" label={pt("pro.badge")} />}
          description={pt("time_tracking.toggle_description")}
          control={
            <Switch
              size="sm"
              checked={isEnabled}
              onCheckedChange={handleToggle}
              aria-label={pt("time_tracking.toggle_title")}
            />
          }
        />

        <div className="rounded-lg border border-subtle bg-layer-2 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-body-sm-semibold text-primary">{pt("time_tracking.project_summary_title")}</h4>
            <Badge variant="neutral" size="xs" label={formatDuration(summary?.total_duration ?? 0)} />
          </div>
          {summary && summary.worklog_count > 0 ? (
            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-md border border-subtle bg-layer-1 p-3">
                <p className="text-caption-md-regular text-tertiary">{pt("time_tracking.project_summary_total")}</p>
                <p className="mt-1 text-h5-semibold text-primary">{formatDuration(summary.total_duration)}</p>
              </div>
              <div className="rounded-md border border-subtle bg-layer-1 p-3">
                <p className="text-caption-md-regular text-tertiary">{pt("time_tracking.project_summary_entries")}</p>
                <p className="mt-1 text-h5-semibold text-primary">{summary.worklog_count}</p>
              </div>
            </div>
          ) : (
            <p className="text-body-xs-regular text-tertiary">{pt("time_tracking.project_summary_empty")}</p>
          )}
        </div>
      </section>
    </SettingsContentWrapper>
  );
}

export default observer(FeaturesTimeTrackingSettingsPage);
