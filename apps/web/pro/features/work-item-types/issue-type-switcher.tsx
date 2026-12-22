/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { ChevronDownOutline } from "@makeplane/propel/icons";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import { setToast } from "@plane/blocks/toast";
import { IssueIdentifier } from "@/components/issues/issue-detail/issue-identifier";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";
import { useIssueType } from "../../hooks/use-issue-type";
import { useProTranslation } from "../../i18n";
import { isProjectIssueTypeEnabled } from "../../types";

type Props = {
  issueId: string;
  disabled: boolean;
};

export const ProIssueTypeSwitcher = observer(function ProIssueTypeSwitcher(props: Props) {
  const { issueId, disabled } = props;
  const { workspaceSlug } = useParams();
  const slug = workspaceSlug?.toString() ?? "";
  const { pt } = useProTranslation();
  const { getProjectById } = useProject();
  const {
    issue: { getIssueById, addIssueToStore },
  } = useIssueDetail();
  const { getProjectWorkItemTypes, getWorkItemTypeById, ensureProjectWorkItemTypes, assignIssueWorkItemType } =
    useIssueType();
  const [isUpdating, setIsUpdating] = useState(false);

  const issue = getIssueById(issueId);
  const projectId = issue?.project_id;
  const project = getProjectById(projectId);
  const isEnabled = isProjectIssueTypeEnabled(project);

  const types = projectId ? getProjectWorkItemTypes(projectId).filter((item) => item.is_active) : [];

  useEffect(() => {
    if (!isEnabled || !slug || !projectId) return;
    void ensureProjectWorkItemTypes(slug, projectId).catch(() => undefined);
  }, [isEnabled, slug, projectId, ensureProjectWorkItemTypes]);

  if (!issue || !projectId) return null;

  if (!isEnabled) {
    return <IssueIdentifier issueId={issueId} projectId={projectId} size="md" enableClickToCopyIdentifier />;
  }

  const currentType = getWorkItemTypeById(projectId, issue.type_id);
  const badgeColor =
    typeof currentType?.logo_props?.color === "string" ? currentType.logo_props.color : "#64748b";

  const handleSelectType = async (nextTypeId: string | null) => {
    if (!slug || !projectId || isUpdating || nextTypeId === (issue.type_id ?? null)) return;
    setIsUpdating(true);
    try {
      const updated = await assignIssueWorkItemType(slug, projectId, issueId, nextTypeId);
      addIssueToStore({
        ...issue,
        type_id: updated.type_id,
        is_epic: nextTypeId ? Boolean(getWorkItemTypeById(projectId, nextTypeId)?.is_epic) : false,
      });
      setToast({ type: "success", title: pt("work_item_types.assigned_success") });
    } catch {
      setToast({ type: "error", title: pt("work_item_types.action_error") });
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <Menu>
        <MenuTrigger
          disabled={disabled || isUpdating}
          render={
            <button
              type="button"
              disabled={disabled || isUpdating}
              aria-label={pt("work_item_types.switcher_label")}
              className="flex items-center gap-1.5 rounded-md border border-subtle bg-layer-1 px-2 py-1 text-caption-md-medium text-secondary transition-colors hover:border-strong hover:text-primary disabled:cursor-not-allowed disabled:opacity-60"
              style={
                currentType
                  ? {
                      color: badgeColor,
                      backgroundColor: `${badgeColor}14`,
                      borderColor: `${badgeColor}45`,
                    }
                  : undefined
              }
            >
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: badgeColor }} />
              <span className="max-w-28 truncate">{currentType?.name ?? pt("work_item_types.switcher_none")}</span>
              {!disabled && <ChevronDownOutline className="size-3 shrink-0 opacity-70" />}
            </button>
          }
        />
        <MenuContent side="bottom" align="start">
          {types.map((item) => {
            const dotColor = typeof item.logo_props?.color === "string" ? item.logo_props.color : "#3b82f6";
            return (
              <MenuItem
                key={item.id}
                label={item.is_epic ? `${item.name} (${pt("work_item_types.badge_epic")})` : item.name}
                icon={<span className="inline-block size-2.5 rounded-full" style={{ backgroundColor: dotColor }} />}
                onClick={() => {
                  void handleSelectType(item.id);
                }}
              />
            );
          })}
          {issue.type_id && (
            <MenuItem
              label={pt("work_item_types.switcher_none")}
              onClick={() => {
                void handleSelectType(null);
              }}
            />
          )}
        </MenuContent>
      </Menu>

      <IssueIdentifier issueId={issueId} projectId={projectId} size="md" enableClickToCopyIdentifier />
    </div>
  );
});
