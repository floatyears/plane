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
import { buildProProjectPatch, isProjectIssueTypeEnabled } from "../../types";

type Props = {
  workspaceSlug: string;
  projectId: string;
  isAdmin: boolean;
};

export const ProjectWorkItemTypesFeatureRow = observer(function ProjectWorkItemTypesFeatureRow(props: Props) {
  const { workspaceSlug, projectId, isAdmin } = props;
  const { pt } = useProTranslation();
  const { getProjectById, updateProject } = useProject();

  const currentProjectDetails = getProjectById(projectId);
  const isEnabled = isProjectIssueTypeEnabled(currentProjectDetails);

  const handleToggle = () => {
    if (!workspaceSlug || !projectId || !currentProjectDetails) return;

    const promise = updateProject(
      workspaceSlug,
      projectId,
      buildProProjectPatch({ is_issue_type_enabled: !isEnabled })
    );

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

  return (
    <SettingsBoxedControlItem
      title={pt("work_item_types.toggle_title")}
      titleAccessory={<Badge variant="brand" size="xs" label={pt("pro.badge")} />}
      description={pt("work_item_types.toggle_description")}
      control={
        <Switch
          size="sm"
          checked={isEnabled}
          onCheckedChange={handleToggle}
          disabled={!isAdmin}
          aria-label={pt("work_item_types.toggle_title")}
        />
      }
    />
  );
});
