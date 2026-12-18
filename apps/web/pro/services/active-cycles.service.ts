/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";
import type {
  TActiveCycleDetailSummary,
  TActiveCycleStatusFilter,
  TWorkspaceActiveCyclesResponse,
} from "../types";

export class ActiveCyclesService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  async listWorkspaceActiveCycles(
    workspaceSlug: string,
    params?: {
      status?: TActiveCycleStatusFilter;
      project_id?: string;
      search?: string;
    }
  ): Promise<TWorkspaceActiveCyclesResponse> {
    return this.get(`/api/workspaces/${workspaceSlug}/active-cycles/`, { params })
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async getCycleDetailSummary(workspaceSlug: string, cycleId: string): Promise<TActiveCycleDetailSummary> {
    return this.get(`/api/workspaces/${workspaceSlug}/active-cycles/${cycleId}/summary/`)
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }
}
