/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { FolderOutline, MembersOutline } from "@makeplane/propel/icons";
import { ListItem, ListItemLabel } from "@makeplane/propel/components/list";
import { ListItemLink } from "@makeplane/propel/elements/list";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { useUserPermissions } from "@/hooks/store/user";
import { useProTranslation } from "../../i18n";

export const WorkspaceProSidebarItems = observer(function WorkspaceProSidebarItems() {
  const { workspaceSlug } = useParams();
  const pathname = usePathname();
  const slug = workspaceSlug?.toString() ?? "";
  const { pt } = useProTranslation();
  const { allowPermissions } = useUserPermissions();
  const { toggleSidebar, isExtendedSidebarOpened, toggleExtendedSidebar } = useAppTheme();

  if (!slug) return null;

  const canViewWorkspace = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER, EUserPermissions.GUEST],
    EUserPermissionsLevel.WORKSPACE,
    slug
  );
  if (!canViewWorkspace) return null;

  const handleClick = () => {
    if (window.innerWidth < 768) toggleSidebar();
    if (isExtendedSidebarOpened) toggleExtendedSidebar(false);
  };

  const initiativesHref = `/${slug}/initiatives/`;
  const teamspacesHref = `/${slug}/teamspaces/`;

  return (
    <>
      <ListItem density="comfortable">
        <ListItemLink
          href={initiativesHref}
          render={<Link href={initiativesHref} />}
          onClick={handleClick}
          aria-current={pathname.startsWith(`/${slug}/initiatives`) ? "page" : undefined}
        >
          <FolderOutline className="size-4 flex-shrink-0" />
          <ListItemLabel>{pt("initiatives.sidebar_label")}</ListItemLabel>
        </ListItemLink>
      </ListItem>
      <ListItem density="comfortable">
        <ListItemLink
          href={teamspacesHref}
          render={<Link href={teamspacesHref} />}
          onClick={handleClick}
          aria-current={pathname.startsWith(`/${slug}/teamspaces`) ? "page" : undefined}
        >
          <MembersOutline className="size-4 flex-shrink-0" />
          <ListItemLabel>{pt("teamspaces.sidebar_label")}</ListItemLabel>
        </ListItemLink>
      </ListItem>
    </>
  );
});
