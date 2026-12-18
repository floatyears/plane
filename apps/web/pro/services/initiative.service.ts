/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";
import type { TInitiativeState, TWorkspaceInitiative, TWorkspaceInitiativePayload } from "../types";

export class InitiativeService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  async listInitiatives(
    workspaceSlug: string,
    params?: { state?: TInitiativeState | ""; search?: string }
  ): Promise<TWorkspaceInitiative[]> {
    return this.get(`/api/workspaces/${workspaceSlug}/initiatives/`, { params })
      .then((response) => response.data?.results ?? [])
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async createInitiative(workspaceSlug: string, payload: TWorkspaceInitiativePayload): Promise<TWorkspaceInitiative> {
    return this.post(`/api/workspaces/${workspaceSlug}/initiatives/`, payload)
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async updateInitiative(
    workspaceSlug: string,
    initiativeId: string,
    payload: Partial<TWorkspaceInitiativePayload>
  ): Promise<TWorkspaceInitiative> {
    return this.patch(`/api/workspaces/${workspaceSlug}/initiatives/${initiativeId}/`, payload)
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async deleteInitiative(workspaceSlug: string, initiativeId: string): Promise<void> {
    return this.delete(`/api/workspaces/${workspaceSlug}/initiatives/${initiativeId}/`)
      .then(() => undefined)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }
}
