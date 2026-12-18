/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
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
import { InputField } from "@makeplane/propel/components/input-field";
import { Switch } from "@makeplane/propel/components/switch";
import { cn } from "@plane/utils";
import { useProTranslation } from "../../i18n";
import type { TProjectWorkItemType, TProjectWorkItemTypePayload } from "../../types";

const COLOR_PRESETS = ["#3b82f6", "#8b5cf6", "#ef4444", "#f59e0b", "#10b981", "#ec4899", "#06b6d4", "#64748b"];

type Props = {
  isOpen: boolean;
  editingType?: TProjectWorkItemType | null;
  onClose: () => void;
  onSubmit: (payload: TProjectWorkItemTypePayload) => Promise<void>;
};

export function WorkItemTypeModal(props: Props) {
  const { isOpen, editingType, onClose, onSubmit } = props;
  const { pt } = useProTranslation();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState(COLOR_PRESETS[0]);
  const [isEpic, setIsEpic] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(editingType?.name ?? "");
    setDescription(editingType?.description ?? "");
    setColor(
      typeof editingType?.logo_props?.color === "string" ? editingType.logo_props.color : COLOR_PRESETS[0]
    );
    setIsEpic(Boolean(editingType?.is_epic));
    setIsDefault(Boolean(editingType?.is_default));
    setNameError(undefined);
    setIsSubmitting(false);
  }, [isOpen, editingType]);

  const handleFormSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanedName = name.trim();
    if (!cleanedName) {
      setNameError(pt("work_item_types.name_required"));
      return;
    }

    setNameError(undefined);
    setIsSubmitting(true);
    try {
      await onSubmit({
        name: cleanedName,
        description: description.trim(),
        logo_props: { color, icon: isEpic ? "epic" : "work-item" },
        is_epic: isEpic,
        is_default: isEpic ? false : isDefault,
        level: isEpic ? 1 : 0,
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
                  {editingType ? pt("work_item_types.edit_type") : pt("work_item_types.create_type")}
                </DialogTitle>
              </DialogHeading>
            </DialogHeader>
            <DialogBody render={<div className="space-y-4" />}>
              <InputField
                size="lg"
                orientation="vertical"
                id="pro-work-item-type-name"
                type="text"
                label={pt("work_item_types.name_label")}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) setNameError(undefined);
                }}
                error={nameError}
                placeholder={pt("work_item_types.name_placeholder")}
              />

              <InputField
                size="lg"
                orientation="vertical"
                id="pro-work-item-type-description"
                type="text"
                label={pt("work_item_types.description_label")}
                hint={pt("time_tracking.description_hint")}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={pt("work_item_types.description_placeholder")}
              />

              <div className="flex flex-col gap-2">
                <span className="text-body-xs-medium text-secondary">{pt("work_item_types.color_label")}</span>
                <div className="flex flex-wrap items-center gap-2">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      aria-label={preset}
                      onClick={() => setColor(preset)}
                      className={cn(
                        "size-6 rounded-full border-2 transition-transform",
                        color === preset ? "scale-110 border-primary" : "border-transparent"
                      )}
                      style={{ backgroundColor: preset }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-md border border-subtle bg-layer-1 px-3 py-2.5">
                <span className="text-body-xs-medium text-primary">{pt("work_item_types.is_epic_label")}</span>
                <Switch
                  size="sm"
                  checked={isEpic}
                  onCheckedChange={(checked) => {
                    setIsEpic(checked);
                    if (checked) setIsDefault(false);
                  }}
                  aria-label={pt("work_item_types.is_epic_label")}
                />
              </div>

              {!isEpic && (
                <div className="flex items-center justify-between rounded-md border border-subtle bg-layer-1 px-3 py-2.5">
                  <span className="text-body-xs-medium text-primary">{pt("work_item_types.is_default_label")}</span>
                  <Switch
                    size="sm"
                    checked={isDefault}
                    onCheckedChange={setIsDefault}
                    aria-label={pt("work_item_types.is_default_label")}
                  />
                </div>
              )}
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
