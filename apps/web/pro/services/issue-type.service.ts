/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";
import type {
  TProjectEpicCreatePayload,
  TProjectEpicItem,
  TProjectEpicsListResponse,
  TProjectWorkItemType,
  TProjectWorkItemTypeListResponse,
  TProjectWorkItemTypePayload,
} from "../types";

export class IssueTypeService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  async listProjectWorkItemTypes(workspaceSlug: string, projectId: string): Promise<TProjectWorkItemTypeListResponse> {
    return this.get(`/api/workspaces/${workspaceSlug}/projects/${projectId}/work-item-types/`)
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async createProjectWorkItemType(
    workspaceSlug: string,
    projectId: string,
    payload: TProjectWorkItemTypePayload
  ): Promise<TProjectWorkItemType> {
    return this.post(`/api/workspaces/${workspaceSlug}/projects/${projectId}/work-item-types/`, payload)
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async updateProjectWorkItemType(
    workspaceSlug: string,
    projectId: string,
    typeId: string,
    payload: Partial<TProjectWorkItemTypePayload>
  ): Promise<TProjectWorkItemType> {
    return this.patch(`/api/workspaces/${workspaceSlug}/projects/${projectId}/work-item-types/${typeId}/`, payload)
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async deleteProjectWorkItemType(workspaceSlug: string, projectId: string, typeId: string): Promise<void> {
    return this.delete(`/api/workspaces/${workspaceSlug}/projects/${projectId}/work-item-types/${typeId}/`)
      .then(() => undefined)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async assignIssueWorkItemType(
    workspaceSlug: string,
    projectId: string,
    issueId: string,
    typeId: string | null
  ): Promise<{ issue_id: string; type_id: string | null }> {
    return this.patch(`/api/workspaces/${workspaceSlug}/projects/${projectId}/issues/${issueId}/work-item-type/`, {
      type_id: typeId,
    })
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async listProjectEpics(
    workspaceSlug: string,
    projectId: string,
    params?: { search?: string; state_group?: string }
  ): Promise<TProjectEpicsListResponse> {
    return this.get(`/api/workspaces/${workspaceSlug}/projects/${projectId}/epics/`, { params })
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async createProjectEpic(
    workspaceSlug: string,
    projectId: string,
    payload: TProjectEpicCreatePayload
  ): Promise<TProjectEpicItem> {
    return this.post(`/api/workspaces/${workspaceSlug}/projects/${projectId}/epics/`, payload)
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }
}
