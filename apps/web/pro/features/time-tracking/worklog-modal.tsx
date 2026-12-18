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
import type { TIssueWorklog, TIssueWorklogPayload } from "../../types";
import { formatDuration, parseDurationToMinutes } from "../../utils/duration";

type Props = {
  isOpen: boolean;
  worklog?: TIssueWorklog | null;
  onClose: () => void;
  onSubmit: (payload: TIssueWorklogPayload) => Promise<void>;
};

export function WorklogModal(props: Props) {
  const { isOpen, worklog, onClose, onSubmit } = props;
  const { pt } = useProTranslation();

  const [durationInput, setDurationInput] = useState("");
  const [descriptionInput, setDescriptionInput] = useState("");
  const [durationError, setDurationError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDurationInput(worklog ? formatDuration(worklog.duration) : "");
    setDescriptionInput(worklog?.description ?? "");
    setDurationError(undefined);
    setIsSubmitting(false);
  }, [isOpen, worklog]);

  const handleFormSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minutes = parseDurationToMinutes(durationInput);
    if (minutes === null) {
      setDurationError(pt("time_tracking.duration_invalid"));
      return;
    }

    setDurationError(undefined);
    setIsSubmitting(true);
    try {
      await onSubmit({
        duration: minutes,
        description: descriptionInput.trim(),
      });
      onClose();
    } catch {
      // Caller reports toast; keep modal open for retry.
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
                <DialogTitle>{worklog ? pt("time_tracking.edit_worklog") : pt("time_tracking.log_time")}</DialogTitle>
              </DialogHeading>
            </DialogHeader>
            <DialogBody render={<div className="space-y-4" />}>
              <InputField
                size="lg"
                orientation="vertical"
                id="pro-worklog-duration"
                type="text"
                label={pt("time_tracking.duration_label")}
                hint={pt("time_tracking.duration_hint")}
                value={durationInput}
                onChange={(e) => {
                  setDurationInput(e.target.value);
                  if (durationError) setDurationError(undefined);
                }}
                error={durationError}
                placeholder={pt("time_tracking.duration_placeholder")}
              />
              <InputField
                size="lg"
                orientation="vertical"
                id="pro-worklog-description"
                type="text"
                label={pt("time_tracking.description_label")}
                hint={pt("time_tracking.description_hint")}
                value={descriptionInput}
                onChange={(e) => setDescriptionInput(e.target.value)}
                placeholder={pt("time_tracking.description_placeholder")}
              />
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
