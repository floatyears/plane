/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, makeObservable, observable, runInAction } from "mobx";
import { InitiativeService } from "../services/initiative.service";
import type { TInitiativeState, TWorkspaceInitiative, TWorkspaceInitiativePayload } from "../types";

export interface IInitiativeStore {
  initiatives: TWorkspaceInitiative[];
  isLoading: boolean;
  fetchInitiatives: (
    workspaceSlug: string,
    params?: { state?: TInitiativeState | ""; search?: string }
  ) => Promise<TWorkspaceInitiative[]>;
  createInitiative: (workspaceSlug: string, payload: TWorkspaceInitiativePayload) => Promise<TWorkspaceInitiative>;
  updateInitiative: (
    workspaceSlug: string,
    initiativeId: string,
    payload: Partial<TWorkspaceInitiativePayload>
  ) => Promise<TWorkspaceInitiative>;
  deleteInitiative: (workspaceSlug: string, initiativeId: string) => Promise<void>;
  reset: () => void;
}

export class InitiativeStore implements IInitiativeStore {
  initiatives: TWorkspaceInitiative[] = [];
  isLoading = false;

  private initiativeService: InitiativeService;

  constructor() {
    this.initiativeService = new InitiativeService();

    makeObservable(this, {
      initiatives: observable,
      isLoading: observable,
      fetchInitiatives: action,
      createInitiative: action,
      updateInitiative: action,
      deleteInitiative: action,
      reset: action,
    });
  }

  fetchInitiatives = async (
    workspaceSlug: string,
    params?: { state?: TInitiativeState | ""; search?: string }
  ): Promise<TWorkspaceInitiative[]> => {
    runInAction(() => {
      this.isLoading = true;
    });
    try {
      const items = await this.initiativeService.listInitiatives(workspaceSlug, params);
      runInAction(() => {
        this.initiatives = items;
      });
      return items;
    } finally {
      runInAction(() => {
        this.isLoading = false;
      });
    }
  };

  createInitiative = async (
    workspaceSlug: string,
    payload: TWorkspaceInitiativePayload
  ): Promise<TWorkspaceInitiative> => {
    const created = await this.initiativeService.createInitiative(workspaceSlug, payload);
    runInAction(() => {
      this.initiatives = [created, ...this.initiatives];
    });
    return created;
  };

  updateInitiative = async (
    workspaceSlug: string,
    initiativeId: string,
    payload: Partial<TWorkspaceInitiativePayload>
  ): Promise<TWorkspaceInitiative> => {
    const updated = await this.initiativeService.updateInitiative(workspaceSlug, initiativeId, payload);
    runInAction(() => {
      this.initiatives = this.initiatives.map((item) => (item.id === initiativeId ? updated : item));
    });
    return updated;
  };

  deleteInitiative = async (workspaceSlug: string, initiativeId: string): Promise<void> => {
    await this.initiativeService.deleteInitiative(workspaceSlug, initiativeId);
    runInAction(() => {
      this.initiatives = this.initiatives.filter((item) => item.id !== initiativeId);
    });
  };

  reset = (): void => {
    this.initiatives = [];
    this.isLoading = false;
  };
}
