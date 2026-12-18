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
import { Switch } from "@makeplane/propel/components/switch";
import { cn } from "@plane/utils";
import { useMember } from "@/hooks/store/use-member";
import { useProject } from "@/hooks/store/use-project";
import { useProTranslation } from "../../i18n";
import type { TWorkspaceTeamspace, TWorkspaceTeamspacePayload } from "../../types";

type Props = {
  isOpen: boolean;
  editingTeamspace?: TWorkspaceTeamspace | null;
  onClose: () => void;
  onSubmit: (payload: TWorkspaceTeamspacePayload) => Promise<void>;
};

export const TeamspaceModal = observer(function TeamspaceModal(props: Props) {
  const { isOpen, editingTeamspace, onClose, onSubmit } = props;
  const { pt } = useProTranslation();
  const { joinedProjectIds, getPartialProjectById } = useProject();
  const {
    workspace: { workspaceMemberIds },
    getUserDetails,
  } = useMember();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(editingTeamspace?.name ?? "");
    setDescription(editingTeamspace?.description ?? "");
    setIsPrivate(Boolean(editingTeamspace?.is_private));
    setSelectedProjectIds(editingTeamspace?.project_ids ? [...editingTeamspace.project_ids] : []);
    setSelectedMemberIds(editingTeamspace?.member_ids ? [...editingTeamspace.member_ids] : []);
    setNameError(undefined);
    setIsSubmitting(false);
  }, [isOpen, editingTeamspace]);

  const toggleItem = (list: string[], setter: (next: string[]) => void, id: string) => {
    setter(list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
  };

  const handleFormSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanedName = name.trim();
    if (!cleanedName) {
      setNameError(pt("teamspaces.name_required"));
      return;
    }

    setNameError(undefined);
    setIsSubmitting(true);
    try {
      await onSubmit({
        name: cleanedName,
        description: description.trim(),
        is_private: isPrivate,
        project_ids: selectedProjectIds,
        member_ids: selectedMemberIds,
      });
      onClose();
    } catch {
      // Caller handles toast
    } finally {
      setIsSubmitting(false);
    }
  };

  const allMemberIds = workspaceMemberIds ?? [];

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
                  {editingTeamspace ? pt("teamspaces.edit_title") : pt("teamspaces.create_title")}
                </DialogTitle>
              </DialogHeading>
            </DialogHeader>
            <DialogBody render={<div className="space-y-4" />}>
              <InputField
                size="lg"
                orientation="vertical"
                id="pro-teamspace-name"
                type="text"
                label={pt("teamspaces.name_label")}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) setNameError(undefined);
                }}
                error={nameError}
                placeholder={pt("teamspaces.name_placeholder")}
              />

              <InputField
                size="lg"
                orientation="vertical"
                id="pro-teamspace-desc"
                type="text"
                label={pt("work_item_types.description_label")}
                hint={pt("time_tracking.description_hint")}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={pt("teamspaces.description_placeholder")}
              />

              <div className="flex items-center justify-between rounded-md border border-subtle bg-layer-1 px-3 py-2.5">
                <span className="text-body-xs-medium text-primary">{pt("teamspaces.private_label")}</span>
                <Switch
                  size="sm"
                  checked={isPrivate}
                  onCheckedChange={setIsPrivate}
                  aria-label={pt("teamspaces.private_label")}
                />
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-body-xs-medium text-secondary">{pt("initiatives.projects_label")}</span>
                <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-subtle bg-layer-1 p-2.5">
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
                          onClick={() => toggleItem(selectedProjectIds, setSelectedProjectIds, pid)}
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

              {allMemberIds.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="text-body-xs-medium text-secondary">{pt("teamspaces.members_label")}</span>
                  <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-subtle bg-layer-1 p-2.5">
                    {allMemberIds.map((uid) => {
                      const member = getUserDetails(uid);
                      const label =
                        member?.display_name ||
                        [member?.first_name, member?.last_name].filter(Boolean).join(" ") ||
                        uid.slice(0, 8);
                      const selected = selectedMemberIds.includes(uid);
                      return (
                        <button
                          key={uid}
                          type="button"
                          onClick={() => toggleItem(selectedMemberIds, setSelectedMemberIds, uid)}
                          className={cn(
                            "rounded-md border px-2 py-1 text-caption-md-medium transition-colors",
                            selected
                              ? "border-accent-strong bg-accent-primary/15 text-primary"
                              : "border-subtle bg-layer-2 text-tertiary hover:text-primary"
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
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
});
