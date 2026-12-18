# Plane Pro Isolation Architecture

This directory documents and supports the isolated Plane Pro implementation on the `pro-main` branch, designed so upstream releases from `makeplane/plane` can be merged with minimal conflict.

## Core Design Rules

1. **Zero edits to upstream Django models & migrations**
   - All backend Pro models live in `apps/api/plane_pro/models/` (table prefix `pro_*`) and link to core tables via `ForeignKey` / `OneToOneField`.
   - The app is named `plane_pro` (outside the `plane.*` namespace), so upstream `apps/api/migrations_lockfile.txt` never changes when you run `makemigrations plane_pro`.
   - Backend settings (`plane_pro.settings.*`) import upstream `plane.settings.*` and apply Pro settings via `apply_pro_settings()`.
   - Backend routing (`plane_pro.urls`) mounts Pro endpoints before `include("plane.urls")`.
2. **Thin glue in `apps/web` + isolated `apps/web/pro/`**
   - Routes register through upstream's `apps/web/app/routes/extended.ts` -> `apps/web/pro/routes/index.ts` (merged by `mergeRoutes()`). Route entrypoints sit under `apps/web/app/routes/pro/`.
   - MobX stores attach to `ProRootStore extends CoreRootStore` (`apps/web/pro/store/root.store.ts`).
   - Core UI hooks use `<ProSlot name="..." />` (`apps/web/pro/slots/pro-slot.tsx`), keeping edits inside upstream components to 1-3 lines.
   - Pro translations live in `apps/web/pro/i18n/` (`useProTranslation`) so upstream `packages/i18n` multi-locale sync checks stay untouched.
3. **Overlay deployment & clean Git mirror**
   - `preview` stays an untouched mirror of `upstream/preview`. All Pro work lives on `pro-main`.
   - Use `docker-compose.pro.yml` (production) or `docker-compose-local.pro.yml` (local dev) instead of editing upstream compose files.

## Roadmap Status

| # | Module | Backend (`apps/api/plane_pro`) | Frontend (`apps/web/pro`) | Status |
|---|---|---|---|---|
| 1 | Time Tracking / Worklogs | `IssueWorklog`, `0001_initial`, CRUD + Project Summary API | `WorklogStore`, Project Settings page/toggle, Issue Detail & Peek Sidebar | Done |
| 2 | Workspace Active Cycles | `WorkspaceActiveCyclesEndpoint` + cycle snapshot summary API | `ActiveCyclesStore`, KPI + filter + snapshot drill-down view | Done |
| 3 | Work Item Types & Epics | Reuse `db.IssueType` / `db.ProjectIssueType` + Type/Epic CRUD & assign API | `IssueTypeStore`, Project Settings manager, inline Type Switcher, Epics view | Done |
| 4 | Custom Properties | `IssuePropertyDefinition`, `IssuePropertyValue`, `0002_*` migration + typed validation API | `CustomPropertyStore`, Project Settings editor, inline Issue Detail & Peek sidebar fields | Done |
| 5 | Initiatives & Teamspaces | `Initiative`, `Teamspace` & link tables in `0002_*` migration + rollup/visibility APIs | `InitiativeStore`, `TeamspaceStore`, Workspace sidebar links + full management pages | Done |

## Common Commands

```powershell
# Audit upstream core invasion footprint
.\pro\tools\audit-core-diff.ps1

# Sync with an upstream release tag (recommended) or preview
.\pro\tools\sync-upstream.ps1 -TargetRef v1.5.2

# Local development stack with Plane Pro enabled
docker compose -f docker-compose-local.yml -f docker-compose-local.pro.yml up --build

# Run Plane Pro backend tests inside Docker test stack
docker compose -f docker-compose-test.yml run --rm api-tests `
  pytest -o DJANGO_SETTINGS_MODULE=plane_pro.settings.test plane_pro/tests/
```
