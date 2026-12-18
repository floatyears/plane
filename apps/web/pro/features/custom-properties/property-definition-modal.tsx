/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { AddOutline, DeleteOutline } from "@makeplane/propel/icons";
import { Button } from "@makeplane/propel/components/button";
import {
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { InputField } from "@makeplane/propel/components/input-field";
import { Switch } from "@makeplane/propel/components/switch";
import { useProTranslation } from "../../i18n";
import type {
  TCustomPropertyOption,
  TCustomPropertyType,
  TIssuePropertyDefinition,
  TIssuePropertyDefinitionPayload,
} from "../../types";

const PROPERTY_TYPES: TCustomPropertyType[] = ["TEXT", "NUMBER", "BOOLEAN", "DATE", "SELECT", "MULTI_SELECT", "URL"];
const OPTION_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#64748b"];

type Props = {
  isOpen: boolean;
  editingProperty?: TIssuePropertyDefinition | null;
  onClose: () => void;
  onSubmit: (payload: TIssuePropertyDefinitionPayload) => Promise<void>;
};

export function CustomPropertyModal(props: Props) {
  const { isOpen, editingProperty, onClose, onSubmit } = props;
  const { pt } = useProTranslation();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [propertyType, setPropertyType] = useState<TCustomPropertyType>("TEXT");
  const [options, setOptions] = useState<TCustomPropertyOption[]>([]);
  const [newOptionLabel, setNewOptionLabel] = useState("");
  const [isRequired, setIsRequired] = useState(false);
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [optionsError, setOptionsError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const needsOptions = propertyType === "SELECT" || propertyType === "MULTI_SELECT";

  useEffect(() => {
    if (!isOpen) return;
    setName(editingProperty?.name ?? "");
    setDescription(editingProperty?.description ?? "");
    setPropertyType(editingProperty?.property_type ?? "TEXT");
    setOptions(editingProperty?.options ? [...editingProperty.options] : []);
    setNewOptionLabel("");
    setIsRequired(Boolean(editingProperty?.is_required));
    setNameError(undefined);
    setOptionsError(undefined);
    setIsSubmitting(false);
  }, [isOpen, editingProperty]);

  const handleAddOption = () => {
    const label = newOptionLabel.trim();
    if (!label) return;
    const slug =
      label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || `opt-${options.length + 1}`;
    const uniqueId = options.some((o) => o.id === slug) ? `${slug}-${options.length + 1}` : slug;
    const color = OPTION_COLORS[options.length % OPTION_COLORS.length];
    setOptions([...options, { id: uniqueId, label, color }]);
    setNewOptionLabel("");
    if (optionsError) setOptionsError(undefined);
  };

  const handleRemoveOption = (optId: string) => {
    setOptions(options.filter((o) => o.id !== optId));
  };

  const handleFormSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanedName = name.trim();
    if (!cleanedName) {
      setNameError(pt("custom_properties.name_required"));
      return;
    }
    if (needsOptions && options.length === 0) {
      setOptionsError(pt("custom_properties.options_required"));
      return;
    }

    setNameError(undefined);
    setOptionsError(undefined);
    setIsSubmitting(true);
    try {
      await onSubmit({
        name: cleanedName,
        description: description.trim(),
        property_type: propertyType,
        options: needsOptions ? options : [],
        is_required: isRequired,
      });
      onClose();
    } catch {
      // Caller handles toast feedback
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isSubmitting) onClose();
      }}
    >
      <DialogContent size="md">
        <form onSubmit={handleFormSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogMain>
            <DialogHeader>
              <DialogHeading>
                <DialogTitle>
                  {editingProperty ? pt("custom_properties.edit_title") : pt("custom_properties.create_title")}
                </DialogTitle>
              </DialogHeading>
            </DialogHeader>
            <DialogBody render={<div className="space-y-4" />}>
              <InputField
                size="lg"
                orientation="vertical"
                id="pro-custom-prop-name"
                type="text"
                label={pt("custom_properties.name_label")}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) setNameError(undefined);
                }}
                error={nameError}
                placeholder={pt("custom_properties.name_placeholder")}
              />

              <div className="flex flex-col gap-1.5">
                <label htmlFor="pro-custom-prop-type" className="text-body-xs-medium text-secondary">
                  {pt("custom_properties.type_label")}
                </label>
                <select
                  id="pro-custom-prop-type"
                  value={propertyType}
                  onChange={(e) => setPropertyType(e.target.value as TCustomPropertyType)}
                  className="h-9 w-full rounded-md border border-subtle bg-layer-1 px-3 text-body-xs-regular text-primary outline-none focus:border-accent-strong"
                >
                  {PROPERTY_TYPES.map((typeOption) => (
                    <option key={typeOption} value={typeOption}>
                      {typeOption}
                    </option>
                  ))}
                </select>
              </div>

              <InputField
                size="lg"
                orientation="vertical"
                id="pro-custom-prop-desc"
                type="text"
                label={pt("work_item_types.description_label")}
                hint={pt("time_tracking.description_hint")}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={pt("custom_properties.description_placeholder")}
              />

              {needsOptions && (
                <div className="flex flex-col gap-2 rounded-lg border border-subtle bg-layer-1 p-3">
                  <span className="text-body-xs-medium text-primary">{pt("custom_properties.options_label")}</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newOptionLabel}
                      onChange={(e) => setNewOptionLabel(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddOption();
                        }
                      }}
                      placeholder={pt("custom_properties.option_placeholder")}
                      className="h-8 flex-1 rounded-md border border-subtle bg-layer-2 px-2.5 text-body-xs-regular text-primary outline-none focus:border-accent-strong"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      stretch="auto"
                      type="button"
                      icon={<Icon icon={AddOutline} />}
                      label={pt("custom_properties.add_option")}
                      onClick={handleAddOption}
                    />
                  </div>
                  {optionsError && <p className="text-caption-md-regular text-danger-primary">{optionsError}</p>}
                  {options.length > 0 && (
                    <div className="mt-1 flex flex-col gap-1">
                      {options.map((opt) => (
                        <div
                          key={opt.id}
                          className="flex items-center justify-between gap-2 rounded-md border border-subtle bg-layer-2 px-2.5 py-1.5"
                        >
                          <div className="flex items-center gap-2">
                            <span className="size-2.5 rounded-full" style={{ backgroundColor: opt.color }} />
                            <span className="text-caption-md-medium text-primary">{opt.label}</span>
                          </div>
                          <IconButton
                            variant="ghost"
                            size="xs"
                            aria-label={pt("time_tracking.delete")}
                            icon={<Icon icon={DeleteOutline} size="sm" />}
                            onClick={() => handleRemoveOption(opt.id)}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between rounded-md border border-subtle bg-layer-1 px-3 py-2.5">
                <span className="text-body-xs-medium text-primary">{pt("custom_properties.required_label")}</span>
                <Switch
                  size="sm"
                  checked={isRequired}
                  onCheckedChange={setIsRequired}
                  aria-label={pt("custom_properties.required_label")}
                />
              </div>
            </DialogBody>
          </DialogMain>
          <DialogActions>
            <Button
              variant="secondary"
              size="md"
              stretch="auto"
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              label={pt("time_tracking.cancel")}
            />
            <Button
              variant="primary"
              size="md"
              stretch="auto"
              type="submit"
              loading={isSubmitting}
              label={isSubmitting ? pt("time_tracking.saving") : pt("time_tracking.save")}
            />
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
