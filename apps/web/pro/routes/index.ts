/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { layout, route } from "@react-router/dev/routes";
import type { RouteConfigEntry } from "@react-router/dev/routes";

/**
 * Pro route configuration merged into upstream `coreRoutes` via `apps/web/app/routes/extended.ts`.
 *
 * Layout file paths must match `core.ts` verbatim so `mergeRoutes()` deep-merges
 * children into existing layouts without touching `core.ts`.
 * Route entry files live under `app/routes/pro/` (inside `appDirectory`) and re-export
 * the actual page implementation from `apps/web/pro/features/*`.
 */
export const proRoutes: RouteConfigEntry[] = [
  layout("./(all)/layout.tsx", [
    layout("./(all)/[workspaceSlug]/layout.tsx", [
      // Workspace & project-scoped Pro pages
      layout("./(all)/[workspaceSlug]/(projects)/layout.tsx", [
        route(":workspaceSlug/initiatives", "./routes/pro/workspace-initiatives.tsx"),
        route(":workspaceSlug/teamspaces", "./routes/pro/workspace-teamspaces.tsx"),
        layout("./(all)/[workspaceSlug]/(projects)/projects/(detail)/[projectId]/layout.tsx", [
          route(":workspaceSlug/projects/:projectId/epics", "./routes/pro/project-epics.tsx"),
        ]),
      ]),
      // Settings-scoped Pro pages
      layout("./(all)/[workspaceSlug]/(settings)/layout.tsx", [
        layout("./(all)/[workspaceSlug]/(settings)/settings/projects/layout.tsx", [
          layout("./(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/layout.tsx", [
            route(
              ":workspaceSlug/settings/projects/:projectId/features/time-tracking",
              "./routes/pro/project-settings-time-tracking.tsx"
            ),
            route(
              ":workspaceSlug/settings/projects/:projectId/features/work-item-types",
              "./routes/pro/project-settings-work-item-types.tsx"
            ),
            route(
              ":workspaceSlug/settings/projects/:projectId/custom-properties",
              "./routes/pro/project-settings-custom-properties.tsx"
            ),
          ]),
        ]),
      ]),
    ]),
  ]),
];
