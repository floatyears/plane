/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, makeObservable, observable, runInAction } from "mobx";
import { TeamspaceService } from "../services/teamspace.service";
import type { TWorkspaceTeamspace, TWorkspaceTeamspacePayload } from "../types";

export interface ITeamspaceStore {
  teamspaces: TWorkspaceTeamspace[];
  isLoading: boolean;
  fetchTeamspaces: (workspaceSlug: string, params?: { search?: string }) => Promise<TWorkspaceTeamspace[]>;
  createTeamspace: (workspaceSlug: string, payload: TWorkspaceTeamspacePayload) => Promise<TWorkspaceTeamspace>;
  updateTeamspace: (
    workspaceSlug: string,
    teamspaceId: string,
    payload: Partial<TWorkspaceTeamspacePayload>
  ) => Promise<TWorkspaceTeamspace>;
  deleteTeamspace: (workspaceSlug: string, teamspaceId: string) => Promise<void>;
  reset: () => void;
}

export class TeamspaceStore implements ITeamspaceStore {
  teamspaces: TWorkspaceTeamspace[] = [];
  isLoading = false;

  private teamspaceService: TeamspaceService;

  constructor() {
    this.teamspaceService = new TeamspaceService();

    makeObservable(this, {
      teamspaces: observable,
      isLoading: observable,
      fetchTeamspaces: action,
      createTeamspace: action,
      updateTeamspace: action,
      deleteTeamspace: action,
      reset: action,
    });
  }

  fetchTeamspaces = async (workspaceSlug: string, params?: { search?: string }): Promise<TWorkspaceTeamspace[]> => {
    runInAction(() => {
      this.isLoading = true;
    });
    try {
      const items = await this.teamspaceService.listTeamspaces(workspaceSlug, params);
      runInAction(() => {
        this.teamspaces = items;
      });
      return items;
    } finally {
      runInAction(() => {
        this.isLoading = false;
      });
    }
  };

  createTeamspace = async (
    workspaceSlug: string,
    payload: TWorkspaceTeamspacePayload
  ): Promise<TWorkspaceTeamspace> => {
    const created = await this.teamspaceService.createTeamspace(workspaceSlug, payload);
    runInAction(() => {
      this.teamspaces = [created, ...this.teamspaces];
    });
    return created;
  };

  updateTeamspace = async (
    workspaceSlug: string,
    teamspaceId: string,
    payload: Partial<TWorkspaceTeamspacePayload>
  ): Promise<TWorkspaceTeamspace> => {
    const updated = await this.teamspaceService.updateTeamspace(workspaceSlug, teamspaceId, payload);
    runInAction(() => {
      this.teamspaces = this.teamspaces.map((item) => (item.id === teamspaceId ? updated : item));
    });
    return updated;
  };

  deleteTeamspace = async (workspaceSlug: string, teamspaceId: string): Promise<void> => {
    await this.teamspaceService.deleteTeamspace(workspaceSlug, teamspaceId);
    runInAction(() => {
      this.teamspaces = this.teamspaces.filter((item) => item.id !== teamspaceId);
    });
  };

  reset = (): void => {
    this.teamspaces = [];
    this.isLoading = false;
  };
}
