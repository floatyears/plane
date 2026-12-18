/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, makeObservable, observable, runInAction } from "mobx";
import { ActiveCyclesService } from "../services/active-cycles.service";
import type {
  TActiveCycleDetailSummary,
  TActiveCycleStatusFilter,
  TWorkspaceActiveCycleItem,
  TWorkspaceActiveCyclesSummary,
} from "../types";

export interface IActiveCyclesStore {
  cycles: TWorkspaceActiveCycleItem[];
  summary: TWorkspaceActiveCyclesSummary | null;
  detailSummaryByCycleId: Record<string, TActiveCycleDetailSummary>;
  isLoading: boolean;
  loadingDetailByCycleId: Record<string, boolean>;
  error: string | null;
  fetchWorkspaceActiveCycles: (
    workspaceSlug: string,
    params?: {
      status?: TActiveCycleStatusFilter;
      project_id?: string;
      search?: string;
    }
  ) => Promise<TWorkspaceActiveCycleItem[]>;
  fetchCycleDetailSummary: (workspaceSlug: string, cycleId: string) => Promise<TActiveCycleDetailSummary>;
  getCycleDetailSummary: (cycleId: string) => TActiveCycleDetailSummary | undefined;
  isLoadingCycleDetail: (cycleId: string) => boolean;
  reset: () => void;
}

export class ActiveCyclesStore implements IActiveCyclesStore {
  cycles: TWorkspaceActiveCycleItem[] = [];
  summary: TWorkspaceActiveCyclesSummary | null = null;
  detailSummaryByCycleId: Record<string, TActiveCycleDetailSummary> = {};
  isLoading = false;
  loadingDetailByCycleId: Record<string, boolean> = {};
  error: string | null = null;

  private activeCyclesService: ActiveCyclesService;

  constructor() {
    this.activeCyclesService = new ActiveCyclesService();

    makeObservable(this, {
      cycles: observable,
      summary: observable,
      detailSummaryByCycleId: observable,
      isLoading: observable,
      loadingDetailByCycleId: observable,
      error: observable,
      fetchWorkspaceActiveCycles: action,
      fetchCycleDetailSummary: action,
      reset: action,
    });
  }

  getCycleDetailSummary = (cycleId: string): TActiveCycleDetailSummary | undefined =>
    this.detailSummaryByCycleId[cycleId];

  isLoadingCycleDetail = (cycleId: string): boolean => Boolean(this.loadingDetailByCycleId[cycleId]);

  fetchWorkspaceActiveCycles = async (
    workspaceSlug: string,
    params?: {
      status?: TActiveCycleStatusFilter;
      project_id?: string;
      search?: string;
    }
  ): Promise<TWorkspaceActiveCycleItem[]> => {
    runInAction(() => {
      this.isLoading = true;
      this.error = null;
    });
    try {
      const response = await this.activeCyclesService.listWorkspaceActiveCycles(workspaceSlug, params);
      runInAction(() => {
        this.cycles = response.results ?? [];
        this.summary = response.summary ?? null;
      });
      return response.results ?? [];
    } catch (err) {
      runInAction(() => {
        this.error = err instanceof Error ? err.message : "Failed to load active cycles";
      });
      throw err;
    } finally {
      runInAction(() => {
        this.isLoading = false;
      });
    }
  };

  fetchCycleDetailSummary = async (workspaceSlug: string, cycleId: string): Promise<TActiveCycleDetailSummary> => {
    runInAction(() => {
      this.loadingDetailByCycleId[cycleId] = true;
    });
    try {
      const detail = await this.activeCyclesService.getCycleDetailSummary(workspaceSlug, cycleId);
      runInAction(() => {
        this.detailSummaryByCycleId[cycleId] = detail;
      });
      return detail;
    } finally {
      runInAction(() => {
        this.loadingDetailByCycleId[cycleId] = false;
      });
    }
  };

  reset = (): void => {
    this.cycles = [];
    this.summary = null;
    this.detailSummaryByCycleId = {};
    this.isLoading = false;
    this.loadingDetailByCycleId = {};
    this.error = null;
  };
}
