/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { observer } from "mobx-react";
import { ChevronDownOutline } from "@makeplane/propel/icons";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import { useProject } from "@/hooks/store/use-project";
import { useIssueType } from "../../hooks/use-issue-type";
import { useProTranslation } from "../../i18n";
import { isProjectIssueTypeEnabled } from "../../types";

type TProWorkItemTypeSelectProps = {
  workspaceSlug: string | undefined;
  projectId: string | null | undefined;
  value: string | null | undefined;
  onChange: (typeId: string | null) => void;
  disabled?: boolean;
  autoSelectDefault?: boolean;
};

export const ProWorkItemTypeSelect = observer(function ProWorkItemTypeSelect(props: TProWorkItemTypeSelectProps) {
  const { workspaceSlug, projectId, value, onChange, disabled = false, autoSelectDefault = true } = props;
  const slug = workspaceSlug ?? "";
  const { pt } = useProTranslation();
  const { getProjectById } = useProject();
  const { getProjectWorkItemTypes, getWorkItemTypeById, getDefaultWorkItemTypeId, ensureProjectWorkItemTypes } =
    useIssueType();

  const project = getProjectById(projectId ?? undefined);
  const isEnabled = isProjectIssueTypeEnabled(project);
  const activeTypes = projectId ? getProjectWorkItemTypes(projectId).filter((item) => item.is_active) : [];

  useEffect(() => {
    if (!isEnabled || !slug || !projectId) return;
    void ensureProjectWorkItemTypes(slug, projectId)
      .then(() => {
        if (autoSelectDefault && !value) {
          const defaultTypeId = getDefaultWorkItemTypeId(projectId);
          if (defaultTypeId) onChange(defaultTypeId);
        }
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEnabled, slug, projectId, autoSelectDefault]);

  if (!isEnabled || !projectId) return null;

  const selectedType = getWorkItemTypeById(projectId, value);
  const color = typeof selectedType?.logo_props?.color === "string" ? selectedType.logo_props.color : "#64748b";

  return (
    <Menu>
      <MenuTrigger
        disabled={disabled}
        render={
          <button
            type="button"
            disabled={disabled}
            aria-label={pt("work_item_types.switcher_label")}
            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-subtle bg-layer-1 px-2 text-caption-md-medium text-secondary transition-colors hover:border-strong hover:text-primary disabled:cursor-not-allowed disabled:opacity-60"
            style={
              selectedType
                ? {
                    color,
                    backgroundColor: `${color}14`,
                    borderColor: `${color}45`,
                  }
                : undefined
            }
          >
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
            <span className="max-w-24 truncate">{selectedType?.name ?? pt("work_item_types.switcher_none")}</span>
            {!disabled && <ChevronDownOutline className="size-3 shrink-0 opacity-70" />}
          </button>
        }
      />
      <MenuContent side="bottom" align="start">
        {activeTypes.map((item) => {
          const dotColor = typeof item.logo_props?.color === "string" ? item.logo_props.color : "#3b82f6";
          return (
            <MenuItem
              key={item.id}
              label={item.is_epic ? `${item.name} (${pt("work_item_types.badge_epic")})` : item.name}
              icon={<span className="inline-block size-2.5 rounded-full" style={{ backgroundColor: dotColor }} />}
              onClick={() => onChange(item.id)}
            />
          );
        })}
        {value && <MenuItem label={pt("work_item_types.switcher_none")} onClick={() => onChange(null)} />}
      </MenuContent>
    </Menu>
  );
});
