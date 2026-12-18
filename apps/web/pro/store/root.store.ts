/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { CoreRootStore } from "@/store/root.store";
import type { IActiveCyclesStore } from "./active-cycles.store";
import { ActiveCyclesStore } from "./active-cycles.store";
import type { ICustomPropertyStore } from "./custom-property.store";
import { CustomPropertyStore } from "./custom-property.store";
import type { IInitiativeStore } from "./initiative.store";
import { InitiativeStore } from "./initiative.store";
import type { IIssueTypeStore } from "./issue-type.store";
import { IssueTypeStore } from "./issue-type.store";
import type { ITeamspaceStore } from "./teamspace.store";
import { TeamspaceStore } from "./teamspace.store";
import type { IWorklogStore } from "./worklog.store";
import { WorklogStore } from "./worklog.store";

/**
 * Isolated Pro root store extending upstream `CoreRootStore`.
 * Houses all Pro MobX stores without touching `apps/web/store/root.store.ts`.
 */
export class ProRootStore extends CoreRootStore {
  worklog: IWorklogStore;
  activeCycles: IActiveCyclesStore;
  issueType: IIssueTypeStore;
  customProperty: ICustomPropertyStore;
  initiative: IInitiativeStore;
  teamspace: ITeamspaceStore;

  constructor() {
    super();
    this.worklog = new WorklogStore();
    this.activeCycles = new ActiveCyclesStore();
    this.issueType = new IssueTypeStore();
    this.customProperty = new CustomPropertyStore();
    this.initiative = new InitiativeStore();
    this.teamspace = new TeamspaceStore();
  }

  override resetOnSignOut(): void {
    super.resetOnSignOut();
    this.worklog = new WorklogStore();
    this.activeCycles = new ActiveCyclesStore();
    this.issueType = new IssueTypeStore();
    this.customProperty = new CustomPropertyStore();
    this.initiative = new InitiativeStore();
    this.teamspace = new TeamspaceStore();
  }
}

export { ProRootStore as RootStore };
