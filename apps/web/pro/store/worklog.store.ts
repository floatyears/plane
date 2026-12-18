/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, makeObservable, observable, runInAction } from "mobx";
import { WorklogService } from "../services";
import type { TIssueWorklog, TIssueWorklogPayload, TProjectWorklogSummary } from "../types";

export interface IWorklogStore {
  worklogsByIssueId: Record<string, TIssueWorklog[]>;
  totalDurationByIssueId: Record<string, number>;
  loaderByIssueId: Record<string, boolean>;
  projectSummaryById: Record<string, TProjectWorklogSummary>;
  getIssueWorklogs: (issueId: string) => TIssueWorklog[];
  getIssueTotalDuration: (issueId: string) => number;
  isLoadingIssueWorklogs: (issueId: string) => boolean;
  getProjectSummary: (projectId: string) => TProjectWorklogSummary | undefined;
  fetchIssueWorklogs: (workspaceSlug: string, projectId: string, issueId: string) => Promise<TIssueWorklog[]>;
  createIssueWorklog: (
    workspaceSlug: string,
    projectId: string,
    issueId: string,
    payload: TIssueWorklogPayload
  ) => Promise<TIssueWorklog>;
  updateIssueWorklog: (
    workspaceSlug: string,
    projectId: string,
    issueId: string,
    worklogId: string,
    payload: Partial<TIssueWorklogPayload>
  ) => Promise<TIssueWorklog>;
  deleteIssueWorklog: (workspaceSlug: string, projectId: string, issueId: string, worklogId: string) => Promise<void>;
  fetchProjectWorklogSummary: (workspaceSlug: string, projectId: string) => Promise<TProjectWorklogSummary>;
  reset: () => void;
}

const sumDurations = (items: TIssueWorklog[]): number => items.reduce((acc, item) => acc + (item.duration || 0), 0);

export class WorklogStore implements IWorklogStore {
  worklogsByIssueId: Record<string, TIssueWorklog[]> = {};
  totalDurationByIssueId: Record<string, number> = {};
  loaderByIssueId: Record<string, boolean> = {};
  projectSummaryById: Record<string, TProjectWorklogSummary> = {};

  private worklogService: WorklogService;

  constructor() {
    this.worklogService = new WorklogService();

    makeObservable(this, {
      worklogsByIssueId: observable,
      totalDurationByIssueId: observable,
      loaderByIssueId: observable,
      projectSummaryById: observable,
      fetchIssueWorklogs: action,
      createIssueWorklog: action,
      updateIssueWorklog: action,
      deleteIssueWorklog: action,
      fetchProjectWorklogSummary: action,
      reset: action,
    });
  }

  getIssueWorklogs = (issueId: string): TIssueWorklog[] => this.worklogsByIssueId[issueId] ?? [];

  getIssueTotalDuration = (issueId: string): number => this.totalDurationByIssueId[issueId] ?? 0;

  isLoadingIssueWorklogs = (issueId: string): boolean => Boolean(this.loaderByIssueId[issueId]);

  getProjectSummary = (projectId: string): TProjectWorklogSummary | undefined => this.projectSummaryById[projectId];

  fetchIssueWorklogs = async (workspaceSlug: string, projectId: string, issueId: string): Promise<TIssueWorklog[]> => {
    runInAction(() => {
      this.loaderByIssueId[issueId] = true;
    });
    try {
      const response = await this.worklogService.listIssueWorklogs(workspaceSlug, projectId, issueId);
      runInAction(() => {
        this.worklogsByIssueId[issueId] = response.results ?? [];
        this.totalDurationByIssueId[issueId] = response.total_duration ?? sumDurations(response.results ?? []);
      });
      return response.results ?? [];
    } finally {
      runInAction(() => {
        this.loaderByIssueId[issueId] = false;
      });
    }
  };

  createIssueWorklog = async (
    workspaceSlug: string,
    projectId: string,
    issueId: string,
    payload: TIssueWorklogPayload
  ): Promise<TIssueWorklog> => {
    const created = await this.worklogService.createIssueWorklog(workspaceSlug, projectId, issueId, payload);
    runInAction(() => {
      const current = this.worklogsByIssueId[issueId] ?? [];
      const next = [created, ...current];
      this.worklogsByIssueId[issueId] = next;
      this.totalDurationByIssueId[issueId] = sumDurations(next);
    });
    return created;
  };

  updateIssueWorklog = async (
    workspaceSlug: string,
    projectId: string,
    issueId: string,
    worklogId: string,
    payload: Partial<TIssueWorklogPayload>
  ): Promise<TIssueWorklog> => {
    const updated = await this.worklogService.updateIssueWorklog(workspaceSlug, projectId, issueId, worklogId, payload);
    runInAction(() => {
      const current = this.worklogsByIssueId[issueId] ?? [];
      const next = current.map((item) => (item.id === worklogId ? updated : item));
      this.worklogsByIssueId[issueId] = next;
      this.totalDurationByIssueId[issueId] = sumDurations(next);
    });
    return updated;
  };

  deleteIssueWorklog = async (
    workspaceSlug: string,
    projectId: string,
    issueId: string,
    worklogId: string
  ): Promise<void> => {
    await this.worklogService.deleteIssueWorklog(workspaceSlug, projectId, issueId, worklogId);
    runInAction(() => {
      const current = this.worklogsByIssueId[issueId] ?? [];
      const next = current.filter((item) => item.id !== worklogId);
      this.worklogsByIssueId[issueId] = next;
      this.totalDurationByIssueId[issueId] = sumDurations(next);
    });
  };

  fetchProjectWorklogSummary = async (workspaceSlug: string, projectId: string): Promise<TProjectWorklogSummary> => {
    const summary = await this.worklogService.getProjectWorklogSummary(workspaceSlug, projectId);
    runInAction(() => {
      this.projectSummaryById[projectId] = summary;
    });
    return summary;
  };

  reset = (): void => {
    this.worklogsByIssueId = {};
    this.totalDurationByIssueId = {};
    this.loaderByIssueId = {};
    this.projectSummaryById = {};
  };
}
