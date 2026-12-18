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
import { useProTranslation } from "../../i18n";
import type { TProjectEpicCreatePayload } from "../../types";

const PRIORITY_OPTIONS: Array<"none" | "low" | "medium" | "high" | "urgent"> = [
  "none",
  "low",
  "medium",
  "high",
  "urgent",
];

type Props = {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: TProjectEpicCreatePayload) => Promise<void>;
};

export function EpicCreateModal(props: Props) {
  const { isOpen, onClose, onSubmit } = props;
  const { pt } = useProTranslation();

  const [name, setName] = useState("");
  const [priority, setPriority] = useState<"none" | "low" | "medium" | "high" | "urgent">("none");
  const [startDate, setStartDate] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName("");
    setPriority("none");
    setStartDate("");
    setTargetDate("");
    setNameError(undefined);
    setIsSubmitting(false);
  }, [isOpen]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = name.trim();
    if (!cleaned) {
      setNameError(pt("epics.name_required"));
      return;
    }

    setNameError(undefined);
    setIsSubmitting(true);
    try {
      await onSubmit({
        name: cleaned,
        priority,
        start_date: startDate || null,
        target_date: targetDate || null,
      });
      onClose();
    } catch {
      // Caller handles toast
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
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogMain>
            <DialogHeader>
              <DialogHeading>
                <DialogTitle>{pt("epics.create_title")}</DialogTitle>
              </DialogHeading>
            </DialogHeader>
            <DialogBody render={<div className="space-y-4" />}>
              <InputField
                size="lg"
                orientation="vertical"
                id="pro-epic-name"
                type="text"
                label={pt("epics.name_label")}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) setNameError(undefined);
                }}
                error={nameError}
                placeholder={pt("epics.name_placeholder")}
              />

              <div className="flex flex-col gap-1.5">
                <label htmlFor="pro-epic-priority" className="text-body-xs-medium text-secondary">
                  {pt("epics.priority_label")}
                </label>
                <select
                  id="pro-epic-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as typeof priority)}
                  className="h-9 w-full rounded-md border border-subtle bg-layer-1 px-3 text-body-xs-regular text-primary outline-none focus:border-accent-strong"
                >
                  {PRIORITY_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <InputField
                  size="lg"
                  orientation="vertical"
                  id="pro-epic-start-date"
                  type="date"
                  label={pt("epics.start_date_label")}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
                <InputField
                  size="lg"
                  orientation="vertical"
                  id="pro-epic-target-date"
                  type="date"
                  label={pt("epics.target_date_label")}
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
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
              label={isSubmitting ? pt("time_tracking.saving") : pt("epics.add_epic")}
            />
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
