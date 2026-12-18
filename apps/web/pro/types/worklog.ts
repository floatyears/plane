/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IUserLite } from "@plane/types";

export interface TIssueWorklog {
  id: string;
  issue: string;
  project: string;
  workspace: string;
  logged_by: string | null;
  logged_by_detail?: IUserLite | null;
  description: string;
  /** Duration logged in minutes. */
  duration: number;
  logged_at: string;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface TIssueWorklogListResponse {
  total_duration: number;
  count: number;
  is_time_tracking_enabled: boolean;
  results: TIssueWorklog[];
}

export interface TIssueWorklogPayload {
  duration: number;
  description?: string;
  logged_at?: string;
}

export interface TProjectWorklogSummary {
  project_id: string;
  is_time_tracking_enabled: boolean;
  total_duration: number;
  worklog_count: number;
  by_issue: Array<{
    issue_id: string;
    total_duration: number;
    worklog_count: number;
  }>;
  by_member: Array<{
    logged_by_id: string | null;
    total_duration: number;
    worklog_count: number;
  }>;
}

export interface TProCapabilities {
  edition: string;
  enabled: boolean;
  features: {
    time_tracking: boolean;
    active_cycles: boolean;
    work_item_types: boolean;
    custom_properties: boolean;
    initiatives: boolean;
    teamspaces: boolean;
  };
}
