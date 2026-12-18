/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Badge } from "@makeplane/propel/components/badge";
import { Switch } from "@makeplane/propel/components/switch";
import { setPromiseToast } from "@plane/blocks/toast";
import { SettingsBoxedControlItem } from "@/components/settings/boxed-control-item";
import { useProject } from "@/hooks/store/use-project";
import { useProTranslation } from "../../i18n";
import { buildProProjectPatch, isProjectTimeTrackingEnabled } from "../../types";

type Props = {
  workspaceSlug: string;
  projectId: string;
  isAdmin: boolean;
};

export const ProjectTimeTrackingFeatureRow = observer(function ProjectTimeTrackingFeatureRow(props: Props) {
  const { workspaceSlug, projectId, isAdmin } = props;
  const { pt } = useProTranslation();
  const { getProjectById, updateProject } = useProject();

  const currentProjectDetails = getProjectById(projectId);
  const isEnabled = isProjectTimeTrackingEnabled(currentProjectDetails);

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

  return (
    <SettingsBoxedControlItem
      title={pt("time_tracking.toggle_title")}
      titleAccessory={<Badge variant="brand" size="xs" label={pt("pro.badge")} />}
      description={pt("time_tracking.toggle_description")}
      control={
        <Switch
          size="sm"
          checked={isEnabled}
          onCheckedChange={handleToggle}
          disabled={!isAdmin}
          aria-label={pt("time_tracking.toggle_title")}
        />
      }
    />
  );
});
