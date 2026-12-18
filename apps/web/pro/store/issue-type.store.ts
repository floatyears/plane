/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, makeObservable, observable, runInAction } from "mobx";
import { IssueTypeService } from "../services/issue-type.service";
import type {
  TProjectEpicCreatePayload,
  TProjectEpicItem,
  TProjectWorkItemType,
  TProjectWorkItemTypePayload,
} from "../types";

export interface IIssueTypeStore {
  typesByProjectId: Record<string, TProjectWorkItemType[]>;
  epicsByProjectId: Record<string, TProjectEpicItem[]>;
  loadingTypesByProjectId: Record<string, boolean>;
  loadingEpicsByProjectId: Record<string, boolean>;
  getProjectWorkItemTypes: (projectId: string) => TProjectWorkItemType[];
  getWorkItemTypeById: (projectId: string, typeId: string | null | undefined) => TProjectWorkItemType | undefined;
  getProjectEpics: (projectId: string) => TProjectEpicItem[];
  isLoadingTypes: (projectId: string) => boolean;
  isLoadingEpics: (projectId: string) => boolean;
  fetchProjectWorkItemTypes: (workspaceSlug: string, projectId: string) => Promise<TProjectWorkItemType[]>;
  createProjectWorkItemType: (
    workspaceSlug: string,
    projectId: string,
    payload: TProjectWorkItemTypePayload
  ) => Promise<TProjectWorkItemType>;
  updateProjectWorkItemType: (
    workspaceSlug: string,
    projectId: string,
    typeId: string,
    payload: Partial<TProjectWorkItemTypePayload>
  ) => Promise<TProjectWorkItemType>;
  deleteProjectWorkItemType: (workspaceSlug: string, projectId: string, typeId: string) => Promise<void>;
  assignIssueWorkItemType: (
    workspaceSlug: string,
    projectId: string,
    issueId: string,
    typeId: string | null
  ) => Promise<{ issue_id: string; type_id: string | null }>;
  fetchProjectEpics: (
    workspaceSlug: string,
    projectId: string,
    params?: { search?: string; state_group?: string }
  ) => Promise<TProjectEpicItem[]>;
  createProjectEpic: (
    workspaceSlug: string,
    projectId: string,
    payload: TProjectEpicCreatePayload
  ) => Promise<TProjectEpicItem>;
  reset: () => void;
}

export class IssueTypeStore implements IIssueTypeStore {
  typesByProjectId: Record<string, TProjectWorkItemType[]> = {};
  epicsByProjectId: Record<string, TProjectEpicItem[]> = {};
  loadingTypesByProjectId: Record<string, boolean> = {};
  loadingEpicsByProjectId: Record<string, boolean> = {};

  private issueTypeService: IssueTypeService;

  constructor() {
    this.issueTypeService = new IssueTypeService();

    makeObservable(this, {
      typesByProjectId: observable,
      epicsByProjectId: observable,
      loadingTypesByProjectId: observable,
      loadingEpicsByProjectId: observable,
      fetchProjectWorkItemTypes: action,
      createProjectWorkItemType: action,
      updateProjectWorkItemType: action,
      deleteProjectWorkItemType: action,
      assignIssueWorkItemType: action,
      fetchProjectEpics: action,
      createProjectEpic: action,
      reset: action,
    });
  }

  getProjectWorkItemTypes = (projectId: string): TProjectWorkItemType[] => this.typesByProjectId[projectId] ?? [];

  getWorkItemTypeById = (projectId: string, typeId: string | null | undefined): TProjectWorkItemType | undefined => {
    if (!typeId) return undefined;
    return (this.typesByProjectId[projectId] ?? []).find((item) => item.id === typeId);
  };

  getProjectEpics = (projectId: string): TProjectEpicItem[] => this.epicsByProjectId[projectId] ?? [];

  isLoadingTypes = (projectId: string): boolean => Boolean(this.loadingTypesByProjectId[projectId]);

  isLoadingEpics = (projectId: string): boolean => Boolean(this.loadingEpicsByProjectId[projectId]);

  fetchProjectWorkItemTypes = async (workspaceSlug: string, projectId: string): Promise<TProjectWorkItemType[]> => {
    runInAction(() => {
      this.loadingTypesByProjectId[projectId] = true;
    });
    try {
      const response = await this.issueTypeService.listProjectWorkItemTypes(workspaceSlug, projectId);
      runInAction(() => {
        this.typesByProjectId[projectId] = response.results ?? [];
      });
      return response.results ?? [];
    } finally {
      runInAction(() => {
        this.loadingTypesByProjectId[projectId] = false;
      });
    }
  };

  createProjectWorkItemType = async (
    workspaceSlug: string,
    projectId: string,
    payload: TProjectWorkItemTypePayload
  ): Promise<TProjectWorkItemType> => {
    const created = await this.issueTypeService.createProjectWorkItemType(workspaceSlug, projectId, payload);
    runInAction(() => {
      const current = this.typesByProjectId[projectId] ?? [];
      const adjusted = created.is_default ? current.map((item) => ({ ...item, is_default: false })) : current;
      this.typesByProjectId[projectId] = [...adjusted, created];
    });
    return created;
  };

  updateProjectWorkItemType = async (
    workspaceSlug: string,
    projectId: string,
    typeId: string,
    payload: Partial<TProjectWorkItemTypePayload>
  ): Promise<TProjectWorkItemType> => {
    const updated = await this.issueTypeService.updateProjectWorkItemType(workspaceSlug, projectId, typeId, payload);
    runInAction(() => {
      const current = this.typesByProjectId[projectId] ?? [];
      this.typesByProjectId[projectId] = current.map((item) => {
        if (item.id === typeId) return updated;
        if (updated.is_default) return { ...item, is_default: false };
        return item;
      });
    });
    return updated;
  };

  deleteProjectWorkItemType = async (workspaceSlug: string, projectId: string, typeId: string): Promise<void> => {
    await this.issueTypeService.deleteProjectWorkItemType(workspaceSlug, projectId, typeId);
    runInAction(() => {
      const current = this.typesByProjectId[projectId] ?? [];
      this.typesByProjectId[projectId] = current.filter((item) => item.id !== typeId);
    });
  };

  assignIssueWorkItemType = async (
    workspaceSlug: string,
    projectId: string,
    issueId: string,
    typeId: string | null
  ): Promise<{ issue_id: string; type_id: string | null }> =>
    this.issueTypeService.assignIssueWorkItemType(workspaceSlug, projectId, issueId, typeId);

  fetchProjectEpics = async (
    workspaceSlug: string,
    projectId: string,
    params?: { search?: string; state_group?: string }
  ): Promise<TProjectEpicItem[]> => {
    runInAction(() => {
      this.loadingEpicsByProjectId[projectId] = true;
    });
    try {
      const response = await this.issueTypeService.listProjectEpics(workspaceSlug, projectId, params);
      runInAction(() => {
        this.epicsByProjectId[projectId] = response.results ?? [];
      });
      return response.results ?? [];
    } finally {
      runInAction(() => {
        this.loadingEpicsByProjectId[projectId] = false;
      });
    }
  };

  createProjectEpic = async (
    workspaceSlug: string,
    projectId: string,
    payload: TProjectEpicCreatePayload
  ): Promise<TProjectEpicItem> => {
    const created = await this.issueTypeService.createProjectEpic(workspaceSlug, projectId, payload);
    runInAction(() => {
      const current = this.epicsByProjectId[projectId] ?? [];
      this.epicsByProjectId[projectId] = [created, ...current];
    });
    return created;
  };

  reset = (): void => {
    this.typesByProjectId = {};
    this.epicsByProjectId = {};
    this.loadingTypesByProjectId = {};
    this.loadingEpicsByProjectId = {};
  };
}
