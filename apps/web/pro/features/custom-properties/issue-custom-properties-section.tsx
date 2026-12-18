/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { ListOutline } from "@makeplane/propel/icons";
import { Switch } from "@makeplane/propel/components/switch";
import { setToast } from "@plane/blocks/toast";
import { cn } from "@plane/utils";
import { SidebarPropertyListItem } from "@/components/common/layout/sidebar/property-list-item";
import { IssueDetailSidebarGroup } from "@/components/issues/issue-detail/sidebar-group";
import { useCustomProperty } from "../../hooks/use-custom-property";
import { useProTranslation } from "../../i18n";
import type { TCustomPropertyValue, TIssuePropertyDefinition } from "../../types";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  disabled: boolean;
};

function PropertyFieldEditor(props: {
  definition: TIssuePropertyDefinition;
  value: TCustomPropertyValue;
  disabled: boolean;
  onSave: (value: TCustomPropertyValue) => Promise<void>;
}) {
  const { definition, value, disabled, onSave } = props;
  const { pt } = useProTranslation();
  const [draft, setDraft] = useState<string>(value !== null && value !== undefined ? String(value) : "");

  useEffect(() => {
    setDraft(value !== null && value !== undefined ? String(value) : "");
  }, [value]);

  if (definition.property_type === "BOOLEAN") {
    return (
      <Switch
        size="sm"
        checked={Boolean(value)}
        disabled={disabled}
        onCheckedChange={(checked) => {
          void onSave(checked);
        }}
        aria-label={definition.name}
      />
    );
  }

  if (definition.property_type === "SELECT") {
    return (
      <select
        value={typeof value === "string" ? value : ""}
        disabled={disabled}
        onChange={(e) => {
          void onSave(e.target.value || null);
        }}
        className="h-8 w-full rounded-md border border-subtle bg-layer-1 px-2 text-body-xs-regular text-primary outline-none focus:border-accent-strong disabled:opacity-60"
      >
        <option value="">{pt("custom_properties.value_empty")}</option>
        {definition.options.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.label}
          </option>
        ))}
      </select>
    );
  }

  if (definition.property_type === "MULTI_SELECT") {
    const selected = Array.isArray(value) ? value : [];
    const toggleOpt = (optId: string) => {
      if (disabled) return;
      const next = selected.includes(optId) ? selected.filter((id) => id !== optId) : [...selected, optId];
      void onSave(next);
    };

    return (
      <div className="flex flex-wrap gap-1">
        {definition.options.map((opt) => {
          const isSelected = selected.includes(opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              disabled={disabled}
              onClick={() => toggleOpt(opt.id)}
              className={cn(
                "flex items-center gap-1 rounded-sm border px-2 py-0.5 text-caption-sm-medium transition-colors",
                isSelected
                  ? "border-accent-strong bg-accent-primary/15 text-primary"
                  : "border-subtle bg-layer-1 text-tertiary hover:text-primary"
              )}
            >
              <span className="size-1.5 rounded-full" style={{ backgroundColor: opt.color }} />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  if (definition.property_type === "DATE") {
    return (
      <input
        type="date"
        value={typeof value === "string" ? value : ""}
        disabled={disabled}
        onChange={(e) => {
          void onSave(e.target.value || null);
        }}
        className="h-8 w-full rounded-md border border-subtle bg-layer-1 px-2 text-body-xs-regular text-primary outline-none focus:border-accent-strong disabled:opacity-60"
      />
    );
  }

  const inputType =
    definition.property_type === "NUMBER" ? "number" : definition.property_type === "URL" ? "url" : "text";

  const commitDraft = () => {
    const trimmed = draft.trim();
    const currentString = value !== null && value !== undefined ? String(value) : "";
    if (trimmed === currentString) return;
    if (!trimmed) {
      void onSave(null);
      return;
    }
    if (definition.property_type === "NUMBER") {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) void onSave(parsed);
      return;
    }
    void onSave(trimmed);
  };

  return (
    <input
      type={inputType}
      value={draft}
      disabled={disabled}
      placeholder={definition.property_type === "URL" ? "https://..." : pt("custom_properties.value_empty")}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commitDraft}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commitDraft();
        }
      }}
      className="h-8 w-full rounded-md border border-subtle bg-layer-1 px-2 text-body-xs-regular text-primary outline-none focus:border-accent-strong disabled:opacity-60"
    />
  );
}

export const IssueCustomPropertiesSection = observer(function IssueCustomPropertiesSection(props: Props) {
  const { workspaceSlug, projectId, issueId, disabled } = props;
  const { pt } = useProTranslation();
  const { getProjectDefinitions, getIssueValues, fetchIssuePropertyValues, updateIssuePropertyValue } =
    useCustomProperty();

  useEffect(() => {
    if (!workspaceSlug || !projectId || !issueId) return;
    void fetchIssuePropertyValues(workspaceSlug, projectId, issueId).catch(() => undefined);
  }, [workspaceSlug, projectId, issueId, fetchIssuePropertyValues]);

  const definitions = getProjectDefinitions(projectId).filter((d) => d.is_active);
  if (definitions.length === 0) return null;

  const valuesMap = getIssueValues(issueId);

  const handleSave = async (propertyId: string, nextValue: TCustomPropertyValue) => {
    try {
      await updateIssuePropertyValue(workspaceSlug, projectId, issueId, propertyId, nextValue);
    } catch {
      setToast({ type: "error", title: pt("custom_properties.value_save_error") });
    }
  };

  return (
    <>
      <div className="w-full border-t border-subtle" />

      <IssueDetailSidebarGroup label={pt("custom_properties.title")}>
        {definitions.map((definition) => (
          <SidebarPropertyListItem key={definition.id} icon={ListOutline} label={definition.name}>
            <PropertyFieldEditor
              definition={definition}
              value={valuesMap[definition.id] ?? null}
              disabled={disabled}
              onSave={(nextVal) => handleSave(definition.id, nextVal)}
            />
          </SidebarPropertyListItem>
        ))}
      </IssueDetailSidebarGroup>
    </>
  );
});
