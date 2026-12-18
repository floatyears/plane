/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IUserLite, TLogoProps } from "@plane/types";

export interface TTeamspaceMemberLite extends IUserLite {
  role: number;
}

export interface TTeamspaceProjectLite {
  id: string;
  name: string;
  identifier: string;
  logo_props: TLogoProps;
}

export interface TWorkspaceTeamspace {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  is_private: boolean;
  lead_id: string | null;
  lead_detail: IUserLite | null;
  logo_props: Record<string, unknown>;
  member_ids: string[];
  members: TTeamspaceMemberLite[];
  member_count: number;
  project_ids: string[];
  projects: TTeamspaceProjectLite[];
  project_count: number;
  created_by: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface TWorkspaceTeamspacePayload {
  name: string;
  description?: string;
  is_private?: boolean;
  lead_id?: string | null;
  member_ids?: string[];
  project_ids?: string[];
}
