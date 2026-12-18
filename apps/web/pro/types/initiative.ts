/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IUserLite, TLogoProps } from "@plane/types";

export type TInitiativeState = "DRAFT" | "PLANNED" | "ACTIVE" | "COMPLETED" | "CLOSED";

export interface TInitiativeProjectLite {
  id: string;
  name: string;
  identifier: string;
  logo_props: TLogoProps;
}

export interface TInitiativeEpicLite {
  id: string;
  project_id: string;
  identifier: string;
  name: string;
  state_group: string | null;
}

export interface TWorkspaceInitiative {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  state: TInitiativeState;
  start_date: string | null;
  end_date: string | null;
  lead_id: string | null;
  lead_detail: IUserLite | null;
  logo_props: Record<string, unknown>;
  project_ids: string[];
  projects: TInitiativeProjectLite[];
  epic_ids: string[];
  epics: TInitiativeEpicLite[];
  total_issues: number;
  completed_issues: number;
  completion_percentage: number;
  created_by: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface TWorkspaceInitiativePayload {
  name: string;
  description?: string;
  state?: TInitiativeState;
  start_date?: string | null;
  end_date?: string | null;
  lead_id?: string | null;
  project_ids?: string[];
  epic_ids?: string[];
}
