/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import Link from "next/link";
import { EpicOutline } from "@makeplane/propel/icons";
import { ListItem, ListItemLabel } from "@makeplane/propel/components/list";
import { ListItemLink } from "@makeplane/propel/elements/list";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
import { useProTranslation } from "../../i18n";
import { isProjectIssueTypeEnabled } from "../../types";

type Props = {
  workspaceSlug: string;
  projectId: string;
  pathname: string;
  onNavigate?: () => void;
};

export const ProjectSidebarEpicsItem = observer(function ProjectSidebarEpicsItem(props: Props) {
  const { workspaceSlug, projectId, pathname, onNavigate } = props;
  const { pt } = useProTranslation();
  const { getPartialProjectById, getProjectById } = useProject();
  const { allowPermissions } = useUserPermissions();

  const project = getProjectById(projectId) ?? getPartialProjectById(projectId);
  if (!isProjectIssueTypeEnabled(project)) return null;

  const hasAccess = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER, EUserPermissions.GUEST],
    EUserPermissionsLevel.PROJECT,
    workspaceSlug,
    projectId
  );
  if (!hasAccess) return null;

  const href = `/${workspaceSlug}/projects/${projectId}/epics`;
  const isActive = pathname.includes(href);

  return (
    <ListItem density="compact">
      <ListItemLink
        href={href}
        render={<Link href={href} />}
        onClick={onNavigate}
        aria-current={isActive ? "page" : undefined}
      >
        <EpicOutline className="size-4 flex-shrink-0 stroke-[1.5]" />
        <ListItemLabel>{pt("epics.sidebar_label")}</ListItemLabel>
      </ListItemLink>
    </ListItem>
  );
});
