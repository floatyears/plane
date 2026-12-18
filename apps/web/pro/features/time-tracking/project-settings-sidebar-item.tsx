/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { TimeTrackingOutline } from "@makeplane/propel/icons";
import { EUserPermissions, EUserPermissionsLevel, PROJECT_SETTINGS_CATEGORY } from "@plane/constants";
import { SettingsSidebarItem } from "@/components/settings/sidebar/item";
import { useUserPermissions } from "@/hooks/store/user";
import { useProTranslation } from "../../i18n";

type Props = {
  category: string;
  workspaceSlug?: string;
  projectId: string;
  pathname: string;
};

export const ProjectSettingsTimeTrackingSidebarItem = observer(function ProjectSettingsTimeTrackingSidebarItem(
  props: Props
) {
  const { category, workspaceSlug, projectId, pathname } = props;
  const { pt } = useProTranslation();
  const { allowPermissions } = useUserPermissions();

  if (category !== PROJECT_SETTINGS_CATEGORY.FEATURES || !workspaceSlug) return null;

  const isAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.PROJECT, workspaceSlug, projectId);
  if (!isAdmin) return null;

  const basePath = `/${workspaceSlug}/settings/projects/${projectId}/features/time-tracking`;
  const href = `${basePath}/`;
  const isActive = pathname === basePath || pathname.startsWith(href);

  return (
    <SettingsSidebarItem
      as="link"
      href={href}
      isActive={isActive}
      icon={TimeTrackingOutline}
      label={pt("time_tracking.short_title")}
    />
  );
});
