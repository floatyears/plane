/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export interface TProjectWorkItemType {
  id: string;
  project_issue_type_id: string;
  project_id: string;
  workspace_id: string;
  name: string;
  description: string;
  logo_props: {
    color?: string;
    icon?: string;
    [key: string]: unknown;
  };
  is_epic: boolean;
  is_default: boolean;
  is_active: boolean;
  level: number;
  issue_count: number;
  created_at: string | null;
  updated_at: string | null;
}

export interface TProjectWorkItemTypeListResponse {
  is_issue_type_enabled: boolean;
  results: TProjectWorkItemType[];
}

export interface TProjectWorkItemTypePayload {
  name: string;
  description?: string;
  logo_props?: {
    color?: string;
    icon?: string;
  };
  is_epic?: boolean;
  is_default?: boolean;
  is_active?: boolean;
  level?: number;
}

export interface TProjectEpicItem {
  id: string;
  project_id: string;
  workspace_id: string;
  sequence_id: number;
  identifier: string;
  name: string;
  priority: string | null;
  start_date: string | null;
  target_date: string | null;
  state_id: string | null;
  state_detail: {
    id: string;
    name: string;
    color: string;
    group: string;
  } | null;
  type_id: string | null;
  type_detail: {
    id: string;
    name: string;
    logo_props?: { color?: string; icon?: string };
    is_epic: boolean;
  } | null;
  sub_issues_count: number;
  completed_sub_issues_count: number;
  completion_percentage: number;
  created_at: string | null;
  updated_at: string | null;
}

export interface TProjectEpicsListResponse {
  is_issue_type_enabled: boolean;
  epic_type_id: string | null;
  count: number;
  results: TProjectEpicItem[];
}

export interface TProjectEpicCreatePayload {
  name: string;
  description_html?: string;
  priority?: "urgent" | "high" | "medium" | "low" | "none";
  start_date?: string | null;
  target_date?: string | null;
  type_id?: string | null;
}
