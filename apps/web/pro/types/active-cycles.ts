/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IUserLite, TLogoProps } from "@plane/types";

export type TActiveCycleStatusFilter = "current" | "upcoming" | "completed" | "all";

export interface TWorkspaceActiveCycleProjectLite {
  id: string;
  name: string;
  identifier: string;
  logo_props: TLogoProps;
}

export interface TWorkspaceActiveCycleItem {
  id: string;
  workspace_id: string;
  project_id: string;
  project_detail: TWorkspaceActiveCycleProjectLite;
  name: string;
  description: string;
  start_date: string | null;
  end_date: string | null;
  status: "CURRENT" | "UPCOMING" | "COMPLETED" | "DRAFT";
  days_remaining: number | null;
  owned_by_id: string | null;
  owned_by_detail: IUserLite | null;
  total_issues: number;
  completed_issues: number;
  started_issues: number;
  unstarted_issues: number;
  backlog_issues: number;
  cancelled_issues: number;
  high_priority_issues: number;
  overdue_issues: number;
  completion_percentage: number;
  assignee_ids: string[];
}

export interface TWorkspaceActiveCyclesSummary {
  total_active_cycles: number;
  total_projects: number;
  total_issues: number;
  completed_issues: number;
  started_issues: number;
  unstarted_issues: number;
  backlog_issues: number;
  cancelled_issues: number;
  high_priority_issues: number;
  overdue_issues: number;
  overall_completion_percentage: number;
}

export interface TWorkspaceActiveCyclesResponse {
  summary: TWorkspaceActiveCyclesSummary;
  results: TWorkspaceActiveCycleItem[];
}

export interface TActiveCycleAttentionIssue {
  id: string;
  sequence_id: number;
  identifier: string;
  name: string;
  priority: string | null;
  target_date: string | null;
  is_overdue: boolean;
  state_name: string | null;
  state_color: string | null;
  state_group: string;
}

export interface TActiveCycleAssigneeStat {
  id: string;
  first_name?: string;
  last_name?: string;
  display_name?: string;
  avatar_url?: string | null;
  total_issues: number;
  completed_issues: number;
  completion_percentage: number;
}

export interface TActiveCycleDetailSummary {
  cycle_id: string;
  project_id: string;
  attention_issues: TActiveCycleAttentionIssue[];
  assignees: TActiveCycleAssigneeStat[];
}
