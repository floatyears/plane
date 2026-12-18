/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TProject } from "@plane/types";

/**
 * Extended project shape for fields that already exist on the backend
 * `plane.db.models.Project` model without touching `@plane/types`.
 */
export type TProProject = TProject & {
  is_time_tracking_enabled?: boolean;
  is_issue_type_enabled?: boolean;
};

export const isProjectTimeTrackingEnabled = (project: TProject | undefined | null): boolean =>
  Boolean((project as TProProject | undefined | null)?.is_time_tracking_enabled);

export const isProjectIssueTypeEnabled = (project: TProject | undefined | null): boolean =>
  Boolean((project as TProProject | undefined | null)?.is_issue_type_enabled);

export const buildProProjectPatch = (
  patch: Partial<Pick<TProProject, "is_time_tracking_enabled" | "is_issue_type_enabled">>
): Partial<TProject> => patch as Partial<TProject>;
