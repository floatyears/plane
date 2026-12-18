/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";
import type { TWorkspaceTeamspace, TWorkspaceTeamspacePayload } from "../types";

export class TeamspaceService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  async listTeamspaces(workspaceSlug: string, params?: { search?: string }): Promise<TWorkspaceTeamspace[]> {
    return this.get(`/api/workspaces/${workspaceSlug}/teamspaces/`, { params })
      .then((response) => response.data?.results ?? [])
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async createTeamspace(workspaceSlug: string, payload: TWorkspaceTeamspacePayload): Promise<TWorkspaceTeamspace> {
    return this.post(`/api/workspaces/${workspaceSlug}/teamspaces/`, payload)
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async updateTeamspace(
    workspaceSlug: string,
    teamspaceId: string,
    payload: Partial<TWorkspaceTeamspacePayload>
  ): Promise<TWorkspaceTeamspace> {
    return this.patch(`/api/workspaces/${workspaceSlug}/teamspaces/${teamspaceId}/`, payload)
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async deleteTeamspace(workspaceSlug: string, teamspaceId: string): Promise<void> {
    return this.delete(`/api/workspaces/${workspaceSlug}/teamspaces/${teamspaceId}/`)
      .then(() => undefined)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }
}
