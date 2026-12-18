/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";
import type {
  TCustomPropertyValue,
  TIssueCustomPropertiesResponse,
  TIssuePropertyDefinition,
  TIssuePropertyDefinitionPayload,
} from "../types";

export class CustomPropertyService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  async listProjectProperties(
    workspaceSlug: string,
    projectId: string,
    includeInactive = false
  ): Promise<TIssuePropertyDefinition[]> {
    return this.get(`/api/workspaces/${workspaceSlug}/projects/${projectId}/custom-properties/`, {
      params: includeInactive ? { include_inactive: "1" } : undefined,
    })
      .then((response) => response.data?.results ?? [])
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async createProjectProperty(
    workspaceSlug: string,
    projectId: string,
    payload: TIssuePropertyDefinitionPayload
  ): Promise<TIssuePropertyDefinition> {
    return this.post(`/api/workspaces/${workspaceSlug}/projects/${projectId}/custom-properties/`, payload)
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async updateProjectProperty(
    workspaceSlug: string,
    projectId: string,
    propertyId: string,
    payload: Partial<TIssuePropertyDefinitionPayload>
  ): Promise<TIssuePropertyDefinition> {
    return this.patch(
      `/api/workspaces/${workspaceSlug}/projects/${projectId}/custom-properties/${propertyId}/`,
      payload
    )
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async deleteProjectProperty(workspaceSlug: string, projectId: string, propertyId: string): Promise<void> {
    return this.delete(`/api/workspaces/${workspaceSlug}/projects/${projectId}/custom-properties/${propertyId}/`)
      .then(() => undefined)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async getIssuePropertyValues(
    workspaceSlug: string,
    projectId: string,
    issueId: string
  ): Promise<TIssueCustomPropertiesResponse> {
    return this.get(`/api/workspaces/${workspaceSlug}/projects/${projectId}/issues/${issueId}/custom-properties/`)
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }

  async patchIssuePropertyValues(
    workspaceSlug: string,
    projectId: string,
    issueId: string,
    values: Record<string, TCustomPropertyValue>
  ): Promise<{ issue_id: string; values: Record<string, TCustomPropertyValue> }> {
    return this.patch(`/api/workspaces/${workspaceSlug}/projects/${projectId}/issues/${issueId}/custom-properties/`, {
      values,
    })
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }
}
