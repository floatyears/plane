/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useMemo } from "react";
import { WorkItemsOutline } from "@makeplane/propel/icons";
import type { TFilterConfig, TWorkItemFilterProperty } from "@plane/types";
import { COLLECTION_OPERATOR, EQUALITY_OPERATOR } from "@plane/types";
import { createFilterConfig, createOperatorConfigEntry, getMultiSelectConfig } from "@plane/utils";
import type { TFiltersOperatorConfigs } from "@/hooks/rich-filters/use-filters-operator-configs";
import { useProject } from "@/hooks/store/use-project";
import { useIssueType } from "../../hooks/use-issue-type";
import { useProTranslation } from "../../i18n";
import type { TProjectWorkItemType } from "../../types";
import { isProjectIssueTypeEnabled } from "../../types";

type TUseProWorkItemTypeFilterConfigParams = {
  workspaceSlug: string;
  projectId: string | undefined;
  isAllowed: boolean;
  operatorConfigs: TFiltersOperatorConfigs;
};

export function useProWorkItemTypeFilterConfig(
  params: TUseProWorkItemTypeFilterConfigParams
): TFilterConfig<TWorkItemFilterProperty> {
  const { workspaceSlug, projectId, isAllowed, operatorConfigs } = params;
  const { getProjectById } = useProject();
  const { typesByProjectId, ensureProjectWorkItemTypes } = useIssueType();
  const { pt } = useProTranslation();

  const project = getProjectById(projectId);
  const isWorkItemTypesEnabled = isProjectIssueTypeEnabled(project);
  const rawWorkItemTypes = projectId ? typesByProjectId[projectId] : undefined;
  const workItemTypes = useMemo(
    () => (rawWorkItemTypes ? rawWorkItemTypes.filter((item) => item.is_active) : []),
    [rawWorkItemTypes]
  );

  useEffect(() => {
    if (!isWorkItemTypesEnabled || !workspaceSlug || !projectId) return;
    void ensureProjectWorkItemTypes(workspaceSlug, projectId).catch(() => undefined);
  }, [isWorkItemTypesEnabled, workspaceSlug, projectId, ensureProjectWorkItemTypes]);

  const filterLabel = pt("work_item_types.short_title");

  return useMemo(() => {
    const isEnabled = isAllowed && isWorkItemTypesEnabled && workItemTypes.length > 0;
    const filterParams = {
      isEnabled,
      ...operatorConfigs,
    };

    return createFilterConfig<TWorkItemFilterProperty>({
      id: "type_id",
      label: filterLabel,
      isEnabled,
      icon: WorkItemsOutline,
      supportedOperatorConfigsMap: new Map([
        createOperatorConfigEntry(COLLECTION_OPERATOR.IN, filterParams, (updatedParams) =>
          getMultiSelectConfig<TProjectWorkItemType, string, string>(
            {
              items: workItemTypes,
              getId: (item) => item.id,
              getLabel: (item) => item.name,
              getValue: (item) => item.id,
              getIconData: (item) => (typeof item.logo_props?.color === "string" ? item.logo_props.color : "#3b82f6"),
            },
            {
              singleValueOperator: EQUALITY_OPERATOR.EXACT,
              ...updatedParams,
            },
            {
              getOptionIcon: (color) => (
                <span className="flex size-2.5 flex-shrink-0 rounded-full" style={{ backgroundColor: color }} />
              ),
            }
          )
        ),
      ]),
    });
  }, [isAllowed, isWorkItemTypesEnabled, workItemTypes, operatorConfigs, filterLabel]);
}
