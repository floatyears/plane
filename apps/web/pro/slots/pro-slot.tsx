/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TIssueServiceType } from "@plane/types";
import {
  WorkspaceActiveCyclesProBadge,
  WorkspaceActiveCyclesProView,
} from "../features/active-cycles";
import { ProIssueAttachmentImageItem } from "../features/attachment-preview";
import {
  IssueCustomPropertiesSection,
  ProjectSettingsCustomPropertiesSidebarItem,
} from "../features/custom-properties";
import { WorkspaceProSidebarItems } from "../features/teamspaces";
import {
  IssueWorklogSection,
  ProjectSettingsTimeTrackingSidebarItem,
  ProjectTimeTrackingFeatureRow,
} from "../features/time-tracking";
import {
  ProIssueTypeSwitcher,
  ProWorkItemTypeBadge,
  ProWorkItemTypeSelect,
  ProjectSettingsWorkItemTypesSidebarItem,
  ProjectSidebarEpicsItem,
  ProjectWorkItemTypesFeatureRow,
} from "../features/work-item-types";

export type TProSlotProps =
  | {
      name: "issue.attachment.image_item";
      attachmentId: string;
      disabled?: boolean;
      issueServiceType?: TIssueServiceType;
    }
  | {
      name: "issue.detail.sidebar";
      workspaceSlug: string;
      projectId: string;
      issueId: string;
      disabled: boolean;
    }
  | {
      name: "issue.type.switcher";
      issueId: string;
      disabled: boolean;
    }
  | {
      name: "issue.type.badge";
      projectId: string;
      typeId?: string | null;
      size?: "xs" | "sm";
    }
  | {
      name: "issue.modal.type_select";
      workspaceSlug: string | undefined;
      projectId: string | null | undefined;
      value: string | null | undefined;
      onChange: (typeId: string | null) => void;
      autoSelectDefault?: boolean;
      disabled?: boolean;
    }
  | {
      name: "project.settings.features.list";
      workspaceSlug: string;
      projectId: string;
      isAdmin: boolean;
    }
  | {
      name: "project.settings.sidebar.category";
      category: string;
      workspaceSlug?: string;
      projectId: string;
      pathname: string;
    }
  | {
      name: "project.sidebar.navigation";
      workspaceSlug: string;
      projectId: string;
      pathname: string;
      onNavigate?: () => void;
    }
  | {
      name: "workspace.active_cycles.page";
    }
  | {
      name: "workspace.active_cycles.header_badge";
    }
  | {
      name: "workspace.sidebar.navigation";
    };

/**
 * Single typed extension point used by minimal glue hooks in upstream CE components.
 * Keep all Pro UI mounted through `ProSlot` so core files only need 1-3 lines of glue
 * and never accumulate large merge conflicts when syncing upstream releases.
 */
export function ProSlot(props: TProSlotProps) {
  switch (props.name) {
    case "issue.attachment.image_item":
      return (
        <ProIssueAttachmentImageItem
          attachmentId={props.attachmentId}
          disabled={props.disabled}
          issueServiceType={props.issueServiceType}
        />
      );
    case "issue.detail.sidebar":
      return (
        <>
          <IssueCustomPropertiesSection
            workspaceSlug={props.workspaceSlug}
            projectId={props.projectId}
            issueId={props.issueId}
            disabled={props.disabled}
          />
          <IssueWorklogSection
            workspaceSlug={props.workspaceSlug}
            projectId={props.projectId}
            issueId={props.issueId}
            disabled={props.disabled}
          />
        </>
      );
    case "issue.type.switcher":
      return <ProIssueTypeSwitcher issueId={props.issueId} disabled={props.disabled} />;
    case "issue.type.badge":
      return <ProWorkItemTypeBadge projectId={props.projectId} typeId={props.typeId} size={props.size} />;
    case "issue.modal.type_select":
      return (
        <ProWorkItemTypeSelect
          workspaceSlug={props.workspaceSlug}
          projectId={props.projectId}
          value={props.value}
          onChange={props.onChange}
          autoSelectDefault={props.autoSelectDefault}
          disabled={props.disabled}
        />
      );
    case "project.settings.features.list":
      return (
        <>
          <ProjectTimeTrackingFeatureRow
            workspaceSlug={props.workspaceSlug}
            projectId={props.projectId}
            isAdmin={props.isAdmin}
          />
          <ProjectWorkItemTypesFeatureRow
            workspaceSlug={props.workspaceSlug}
            projectId={props.projectId}
            isAdmin={props.isAdmin}
          />
        </>
      );
    case "project.settings.sidebar.category":
      return (
        <>
          <ProjectSettingsTimeTrackingSidebarItem
            category={props.category}
            workspaceSlug={props.workspaceSlug}
            projectId={props.projectId}
            pathname={props.pathname}
          />
          <ProjectSettingsWorkItemTypesSidebarItem
            category={props.category}
            workspaceSlug={props.workspaceSlug}
            projectId={props.projectId}
            pathname={props.pathname}
          />
          <ProjectSettingsCustomPropertiesSidebarItem
            category={props.category}
            workspaceSlug={props.workspaceSlug}
            projectId={props.projectId}
            pathname={props.pathname}
          />
        </>
      );
    case "project.sidebar.navigation":
      return (
        <ProjectSidebarEpicsItem
          workspaceSlug={props.workspaceSlug}
          projectId={props.projectId}
          pathname={props.pathname}
          onNavigate={props.onNavigate}
        />
      );
    case "workspace.active_cycles.page":
      return <WorkspaceActiveCyclesProView />;
    case "workspace.active_cycles.header_badge":
      return <WorkspaceActiveCyclesProBadge />;
    case "workspace.sidebar.navigation":
      return <WorkspaceProSidebarItems />;
    default:
      return null;
  }
}
