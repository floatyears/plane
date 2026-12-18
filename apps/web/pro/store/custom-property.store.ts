/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, makeObservable, observable, runInAction } from "mobx";
import { CustomPropertyService } from "../services/custom-property.service";
import type {
  TCustomPropertyValue,
  TIssuePropertyDefinition,
  TIssuePropertyDefinitionPayload,
} from "../types";

export interface ICustomPropertyStore {
  definitionsByProjectId: Record<string, TIssuePropertyDefinition[]>;
  valuesByIssueId: Record<string, Record<string, TCustomPropertyValue>>;
  getProjectDefinitions: (projectId: string) => TIssuePropertyDefinition[];
  getIssueValues: (issueId: string) => Record<string, TCustomPropertyValue>;
  fetchProjectDefinitions: (
    workspaceSlug: string,
    projectId: string,
    includeInactive?: boolean
  ) => Promise<TIssuePropertyDefinition[]>;
  createProjectDefinition: (
    workspaceSlug: string,
    projectId: string,
    payload: TIssuePropertyDefinitionPayload
  ) => Promise<TIssuePropertyDefinition>;
  updateProjectDefinition: (
    workspaceSlug: string,
    projectId: string,
    propertyId: string,
    payload: Partial<TIssuePropertyDefinitionPayload>
  ) => Promise<TIssuePropertyDefinition>;
  deleteProjectDefinition: (workspaceSlug: string, projectId: string, propertyId: string) => Promise<void>;
  fetchIssuePropertyValues: (workspaceSlug: string, projectId: string, issueId: string) => Promise<void>;
  updateIssuePropertyValue: (
    workspaceSlug: string,
    projectId: string,
    issueId: string,
    propertyId: string,
    value: TCustomPropertyValue
  ) => Promise<void>;
  reset: () => void;
}

export class CustomPropertyStore implements ICustomPropertyStore {
  definitionsByProjectId: Record<string, TIssuePropertyDefinition[]> = {};
  valuesByIssueId: Record<string, Record<string, TCustomPropertyValue>> = {};

  private customPropertyService: CustomPropertyService;

  constructor() {
    this.customPropertyService = new CustomPropertyService();

    makeObservable(this, {
      definitionsByProjectId: observable,
      valuesByIssueId: observable,
      fetchProjectDefinitions: action,
      createProjectDefinition: action,
      updateProjectDefinition: action,
      deleteProjectDefinition: action,
      fetchIssuePropertyValues: action,
      updateIssuePropertyValue: action,
      reset: action,
    });
  }

  getProjectDefinitions = (projectId: string): TIssuePropertyDefinition[] =>
    this.definitionsByProjectId[projectId] ?? [];

  getIssueValues = (issueId: string): Record<string, TCustomPropertyValue> => this.valuesByIssueId[issueId] ?? {};

  fetchProjectDefinitions = async (
    workspaceSlug: string,
    projectId: string,
    includeInactive = false
  ): Promise<TIssuePropertyDefinition[]> => {
    const definitions = await this.customPropertyService.listProjectProperties(
      workspaceSlug,
      projectId,
      includeInactive
    );
    runInAction(() => {
      this.definitionsByProjectId[projectId] = definitions;
    });
    return definitions;
  };

  createProjectDefinition = async (
    workspaceSlug: string,
    projectId: string,
    payload: TIssuePropertyDefinitionPayload
  ): Promise<TIssuePropertyDefinition> => {
    const created = await this.customPropertyService.createProjectProperty(workspaceSlug, projectId, payload);
    runInAction(() => {
      const current = this.definitionsByProjectId[projectId] ?? [];
      this.definitionsByProjectId[projectId] = [...current, created];
    });
    return created;
  };

  updateProjectDefinition = async (
    workspaceSlug: string,
    projectId: string,
    propertyId: string,
    payload: Partial<TIssuePropertyDefinitionPayload>
  ): Promise<TIssuePropertyDefinition> => {
    const updated = await this.customPropertyService.updateProjectProperty(
      workspaceSlug,
      projectId,
      propertyId,
      payload
    );
    runInAction(() => {
      const current = this.definitionsByProjectId[projectId] ?? [];
      this.definitionsByProjectId[projectId] = current.map((item) => (item.id === propertyId ? updated : item));
    });
    return updated;
  };

  deleteProjectDefinition = async (workspaceSlug: string, projectId: string, propertyId: string): Promise<void> => {
    await this.customPropertyService.deleteProjectProperty(workspaceSlug, projectId, propertyId);
    runInAction(() => {
      const current = this.definitionsByProjectId[projectId] ?? [];
      this.definitionsByProjectId[projectId] = current.filter((item) => item.id !== propertyId);
    });
  };

  fetchIssuePropertyValues = async (workspaceSlug: string, projectId: string, issueId: string): Promise<void> => {
    const response = await this.customPropertyService.getIssuePropertyValues(workspaceSlug, projectId, issueId);
    runInAction(() => {
      this.definitionsByProjectId[projectId] = response.definitions ?? [];
      this.valuesByIssueId[issueId] = response.values ?? {};
    });
  };

  updateIssuePropertyValue = async (
    workspaceSlug: string,
    projectId: string,
    issueId: string,
    propertyId: string,
    value: TCustomPropertyValue
  ): Promise<void> => {
    const response = await this.customPropertyService.patchIssuePropertyValues(workspaceSlug, projectId, issueId, {
      [propertyId]: value,
    });
    runInAction(() => {
      this.valuesByIssueId[issueId] = response.values ?? {};
    });
  };

  reset = (): void => {
    this.definitionsByProjectId = {};
    this.valuesByIssueId = {};
  };
}
