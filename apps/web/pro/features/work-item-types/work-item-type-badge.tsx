/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { useProject } from "@/hooks/store/use-project";
import { useIssueType } from "../../hooks/use-issue-type";
import { isProjectIssueTypeEnabled } from "../../types";

type TProWorkItemTypeBadgeProps = {
  projectId: string;
  typeId?: string | null;
  size?: "xs" | "sm";
};

export const ProWorkItemTypeBadge = observer(function ProWorkItemTypeBadge(props: TProWorkItemTypeBadgeProps) {
  const { projectId, typeId, size = "xs" } = props;
  const { workspaceSlug } = useParams();
  const slug = workspaceSlug?.toString() ?? "";
  const { getProjectById } = useProject();
  const { getWorkItemTypeById, ensureProjectWorkItemTypes } = useIssueType();

  const project = getProjectById(projectId);
  const isEnabled = isProjectIssueTypeEnabled(project);

  useEffect(() => {
    if (!isEnabled || !slug || !projectId) return;
    void ensureProjectWorkItemTypes(slug, projectId).catch(() => undefined);
  }, [isEnabled, slug, projectId, ensureProjectWorkItemTypes]);

  if (!isEnabled || !typeId) return null;

  const workItemType = getWorkItemTypeById(projectId, typeId);
  if (!workItemType) return null;

  const color = typeof workItemType.logo_props?.color === "string" ? workItemType.logo_props.color : "#3b82f6";

  return (
    <span
      title={workItemType.name}
      className={
        size === "xs"
          ? "inline-flex shrink-0 items-center gap-1 rounded-sm border px-1.5 py-0.5 text-[11px] leading-none font-medium"
          : "inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-2 py-0.5 text-caption-sm-medium leading-none"
      }
      style={{
        color,
        backgroundColor: `${color}1A`,
        borderColor: `${color}4D`,
      }}
    >
      <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <span className="max-w-20 truncate">{workItemType.name}</span>
    </span>
  );
});
