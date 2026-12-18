/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { observer } from "mobx-react";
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
import { cn } from "@plane/utils";
import { useProject } from "@/hooks/store/use-project";
import { useProTranslation } from "../../i18n";
import type { TInitiativeState, TWorkspaceInitiative, TWorkspaceInitiativePayload } from "../../types";

const INITIATIVE_STATES: TInitiativeState[] = ["DRAFT", "PLANNED", "ACTIVE", "COMPLETED", "CLOSED"];

type Props = {
  isOpen: boolean;
  editingInitiative?: TWorkspaceInitiative | null;
  onClose: () => void;
  onSubmit: (payload: TWorkspaceInitiativePayload) => Promise<void>;
};

export const InitiativeModal = observer(function InitiativeModal(props: Props) {
  const { isOpen, editingInitiative, onClose, onSubmit } = props;
  const { pt } = useProTranslation();
  const { joinedProjectIds, getPartialProjectById } = useProject();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [state, setState] = useState<TInitiativeState>("PLANNED");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(editingInitiative?.name ?? "");
    setDescription(editingInitiative?.description ?? "");
    setState(editingInitiative?.state ?? "PLANNED");
    setStartDate(editingInitiative?.start_date ?? "");
    setEndDate(editingInitiative?.end_date ?? "");
    setSelectedProjectIds(editingInitiative?.project_ids ? [...editingInitiative.project_ids] : []);
    setNameError(undefined);
    setIsSubmitting(false);
  }, [isOpen, editingInitiative]);

  const toggleProject = (projectId: string) => {
    setSelectedProjectIds((prev) =>
      prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId]
    );
  };

  const handleFormSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanedName = name.trim();
    if (!cleanedName) {
      setNameError(pt("initiatives.name_required"));
      return;
    }

    setNameError(undefined);
    setIsSubmitting(true);
    try {
      await onSubmit({
        name: cleanedName,
        description: description.trim(),
        state,
        start_date: startDate || null,
        end_date: endDate || null,
        project_ids: selectedProjectIds,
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
        <form onSubmit={handleFormSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogMain>
            <DialogHeader>
              <DialogHeading>
                <DialogTitle>
                  {editingInitiative ? pt("initiatives.edit_title") : pt("initiatives.create_title")}
                </DialogTitle>
              </DialogHeading>
            </DialogHeader>
            <DialogBody render={<div className="space-y-4" />}>
              <InputField
                size="lg"
                orientation="vertical"
                id="pro-initiative-name"
                type="text"
                label={pt("initiatives.name_label")}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) setNameError(undefined);
                }}
                error={nameError}
                placeholder={pt("initiatives.name_placeholder")}
              />

              <InputField
                size="lg"
                orientation="vertical"
                id="pro-initiative-desc"
                type="text"
                label={pt("work_item_types.description_label")}
                hint={pt("time_tracking.description_hint")}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={pt("initiatives.description_placeholder")}
              />

              <div className="flex flex-col gap-1.5">
                <label htmlFor="pro-initiative-state" className="text-body-xs-medium text-secondary">
                  {pt("initiatives.state_label")}
                </label>
                <select
                  id="pro-initiative-state"
                  value={state}
                  onChange={(e) => setState(e.target.value as TInitiativeState)}
                  className="h-9 w-full rounded-md border border-subtle bg-layer-1 px-3 text-body-xs-regular text-primary outline-none focus:border-accent-strong"
                >
                  {INITIATIVE_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <InputField
                  size="lg"
                  orientation="vertical"
                  id="pro-initiative-start"
                  type="date"
                  label={pt("epics.start_date_label")}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
                <InputField
                  size="lg"
                  orientation="vertical"
                  id="pro-initiative-end"
                  type="date"
                  label={pt("epics.target_date_label")}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-body-xs-medium text-secondary">{pt("initiatives.projects_label")}</span>
                <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-subtle bg-layer-1 p-2.5">
                  {joinedProjectIds.length === 0 ? (
                    <span className="text-caption-md-regular text-tertiary">{pt("initiatives.no_projects")}</span>
                  ) : (
                    joinedProjectIds.map((pid) => {
                      const proj = getPartialProjectById(pid);
                      if (!proj) return null;
                      const selected = selectedProjectIds.includes(pid);
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => toggleProject(pid)}
                          className={cn(
                            "rounded-md border px-2 py-1 text-caption-md-medium transition-colors",
                            selected
                              ? "border-accent-strong bg-accent-primary/15 text-primary"
                              : "border-subtle bg-layer-2 text-tertiary hover:text-primary"
                          )}
                        >
                          {proj.identifier} · {proj.name}
                        </button>
                      );
                    })
                  )}
                </div>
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
});
