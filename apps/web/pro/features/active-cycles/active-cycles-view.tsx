/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertOctagonOutline,
  ChevronDownOutline,
  CyclesOutline,
  SearchOutline,
} from "@makeplane/propel/icons";
import { Badge } from "@makeplane/propel/components/badge";
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { cn, renderFormattedDate } from "@plane/utils";
import { useActiveCycles } from "../../hooks/use-active-cycles";
import { useProTranslation } from "../../i18n";
import type { TActiveCycleStatusFilter, TWorkspaceActiveCycleItem } from "../../types";

const STATUS_TABS: Array<{ value: TActiveCycleStatusFilter; labelKey: "active_cycles.tab_current" | "active_cycles.tab_upcoming" | "active_cycles.tab_completed" | "active_cycles.tab_all" }> = [
  { value: "current", labelKey: "active_cycles.tab_current" },
  { value: "upcoming", labelKey: "active_cycles.tab_upcoming" },
  { value: "completed", labelKey: "active_cycles.tab_completed" },
  { value: "all", labelKey: "active_cycles.tab_all" },
];

const formatDateShort = (value: string | null): string =>
  value ? renderFormattedDate(new Date(value), "MMM d, yyyy") || value.slice(0, 10) : "-";

const ActiveCycleCard = observer(function ActiveCycleCard(props: {
  workspaceSlug: string;
  cycle: TWorkspaceActiveCycleItem;
}) {
  const { workspaceSlug, cycle } = props;
  const { pt } = useProTranslation();
  const { getCycleDetailSummary, isLoadingCycleDetail, fetchCycleDetailSummary } = useActiveCycles();
  const [isExpanded, setIsExpanded] = useState(false);

  const detail = getCycleDetailSummary(cycle.id);
  const isDetailLoading = isLoadingCycleDetail(cycle.id);

  const handleToggleExpand = () => {
    const next = !isExpanded;
    setIsExpanded(next);
    if (next && !detail) {
      void fetchCycleDetailSummary(workspaceSlug, cycle.id).catch(() => undefined);
    }
  };

  const total = Math.max(1, cycle.total_issues);
  const completedWidth = (cycle.completed_issues / total) * 100;
  const startedWidth = (cycle.started_issues / total) * 100;
  const unstartedWidth = (cycle.unstarted_issues / total) * 100;
  const backlogWidth = (cycle.backlog_issues / total) * 100;

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-subtle bg-layer-2 p-4 transition-colors hover:border-strong">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral" size="xs" label={cycle.project_detail.identifier} />
            <span className="truncate text-caption-md-medium text-tertiary">{cycle.project_detail.name}</span>
          </div>
          <Link
            href={`/${workspaceSlug}/projects/${cycle.project_id}/cycles/${cycle.id}/`}
            className="truncate text-body-md-semibold text-primary hover:underline"
          >
            {cycle.name}
          </Link>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {cycle.days_remaining !== null && cycle.status === "CURRENT" && (
            <Badge
              variant="brand"
              size="xs"
              label={`${cycle.days_remaining}d ${pt("active_cycles.days_left_suffix")}`}
            />
          )}
          <span className="text-body-sm-semibold text-primary">{cycle.completion_percentage}%</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-caption-md-regular text-tertiary">
        <span>
          {formatDateShort(cycle.start_date)} → {formatDateShort(cycle.end_date)}
        </span>
        <span>
          {cycle.completed_issues} / {cycle.total_issues} {pt("active_cycles.completed_label")}
        </span>
      </div>

      {/* Stacked state progress bar */}
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-layer-1">
        {completedWidth > 0 && <div className="h-full bg-success-primary" style={{ width: `${completedWidth}%` }} />}
        {startedWidth > 0 && <div className="h-full bg-warning-primary" style={{ width: `${startedWidth}%` }} />}
        {unstartedWidth > 0 && <div className="h-full bg-accent-primary" style={{ width: `${unstartedWidth}%` }} />}
        {backlogWidth > 0 && <div className="h-full bg-subtle-1" style={{ width: `${backlogWidth}%` }} />}
      </div>

      <div className="grid grid-cols-3 gap-2 text-caption-md-regular">
        <div className="rounded-md bg-layer-1 px-2.5 py-1.5">
          <div className="text-tertiary">{pt("active_cycles.in_progress")}</div>
          <div className="font-medium text-primary">{cycle.started_issues}</div>
        </div>
        <div className="rounded-md bg-layer-1 px-2.5 py-1.5">
          <div className="text-tertiary">{pt("active_cycles.high_priority")}</div>
          <div className="font-medium text-primary">{cycle.high_priority_issues}</div>
        </div>
        <div className="rounded-md bg-layer-1 px-2.5 py-1.5">
          <div className="text-tertiary">{pt("active_cycles.overdue")}</div>
          <div className={cn("font-medium", cycle.overdue_issues > 0 ? "text-danger-primary" : "text-primary")}>
            {cycle.overdue_issues}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-subtle pt-3">
        <button
          type="button"
          onClick={handleToggleExpand}
          className="flex items-center gap-1.5 text-caption-md-medium text-secondary hover:text-primary"
        >
          <ChevronDownOutline className={cn("size-3.5 transition-transform", isExpanded && "rotate-180")} />
          <span>{pt("active_cycles.inspect_snapshot")}</span>
        </button>
        <Link
          href={`/${workspaceSlug}/projects/${cycle.project_id}/cycles/${cycle.id}/`}
          className="text-caption-md-medium text-accent-primary hover:underline"
        >
          {pt("active_cycles.open_cycle")}
        </Link>
      </div>

      {isExpanded && (
        <div className="flex flex-col gap-3 rounded-lg border border-subtle bg-layer-1 p-3">
          {isDetailLoading && !detail ? (
            <p className="text-caption-md-regular text-tertiary">{pt("active_cycles.loading")}</p>
          ) : detail ? (
            <>
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-caption-md-semibold text-primary">
                  <AlertOctagonOutline className="size-3.5 text-warning-primary" />
                  <span>{pt("active_cycles.attention_items")}</span>
                </div>
                {detail.attention_issues.length === 0 ? (
                  <p className="text-caption-md-regular text-tertiary">{pt("active_cycles.no_attention_items")}</p>
                ) : (
                  <div className="flex flex-col gap-1">
                    {detail.attention_issues.slice(0, 5).map((item) => (
                      <Link
                        key={item.id}
                        href={`/${workspaceSlug}/projects/${cycle.project_id}/issues/${item.id}/`}
                        className="flex items-center justify-between gap-2 rounded-sm px-2 py-1 text-caption-md-regular hover:bg-layer-2"
                      >
                        <span className="truncate text-primary">
                          <span className="mr-1.5 font-medium text-tertiary">{item.identifier}</span>
                          {item.name}
                        </span>
                        <span
                          className={cn(
                            "shrink-0 text-caption-sm-medium",
                            item.is_overdue ? "text-danger-primary" : "text-warning-primary"
                          )}
                        >
                          {item.is_overdue ? pt("active_cycles.overdue") : item.priority}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {detail.assignees.length > 0 && (
                <div>
                  <div className="mb-1.5 text-caption-md-semibold text-primary">
                    {pt("active_cycles.assignee_progress")}
                  </div>
                  <div className="flex flex-col gap-1">
                    {detail.assignees.slice(0, 5).map((person) => (
                      <div
                        key={person.id}
                        className="flex items-center justify-between gap-2 px-2 py-0.5 text-caption-md-regular"
                      >
                        <span className="truncate text-secondary">
                          {person.display_name || [person.first_name, person.last_name].filter(Boolean).join(" ") || "-"}
                        </span>
                        <span className="shrink-0 text-tertiary">
                          {person.completed_issues}/{person.total_issues} ({person.completion_percentage}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      )}
    </div>
  );
});

export const WorkspaceActiveCyclesProView = observer(function WorkspaceActiveCyclesProView() {
  const { workspaceSlug } = useParams();
  const slug = workspaceSlug?.toString() ?? "";
  const { pt } = useProTranslation();
  const { cycles, summary, isLoading, fetchWorkspaceActiveCycles } = useActiveCycles();

  const [statusFilter, setStatusFilter] = useState<TActiveCycleStatusFilter>("current");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (!slug) return;
    const timer = setTimeout(() => {
      void fetchWorkspaceActiveCycles(slug, {
        status: statusFilter,
        search: searchQuery.trim() || undefined,
      }).catch(() => undefined);
    }, 150);
    return () => clearTimeout(timer);
  }, [slug, statusFilter, searchQuery, fetchWorkspaceActiveCycles]);

  return (
    <div className="flex w-full flex-col gap-6 pb-8">
      {/* KPI summary row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-subtle bg-layer-2 p-4">
          <div className="text-caption-md-regular text-tertiary">{pt("active_cycles.kpi_cycles")}</div>
          <div className="mt-1 text-h4-semibold text-primary">{summary?.total_active_cycles ?? 0}</div>
        </div>
        <div className="rounded-xl border border-subtle bg-layer-2 p-4">
          <div className="text-caption-md-regular text-tertiary">{pt("active_cycles.kpi_work_items")}</div>
          <div className="mt-1 text-h4-semibold text-primary">
            {summary?.completed_issues ?? 0} / {summary?.total_issues ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-subtle bg-layer-2 p-4">
          <div className="text-caption-md-regular text-tertiary">{pt("active_cycles.kpi_completion")}</div>
          <div className="mt-1 text-h4-semibold text-primary">{summary?.overall_completion_percentage ?? 0}%</div>
        </div>
        <div className="rounded-xl border border-subtle bg-layer-2 p-4">
          <div className="text-caption-md-regular text-tertiary">{pt("active_cycles.kpi_overdue")}</div>
          <div
            className={cn(
              "mt-1 text-h4-semibold",
              (summary?.overdue_issues ?? 0) > 0 ? "text-danger-primary" : "text-primary"
            )}
          >
            {summary?.overdue_issues ?? 0}
          </div>
        </div>
      </div>

      {/* Filter & search bar */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_TABS.map((tab) => (
            <Button
              key={tab.value}
              variant={statusFilter === tab.value ? "primary" : "secondary"}
              size="sm"
              stretch="auto"
              type="button"
              label={pt(tab.labelKey)}
              onClick={() => setStatusFilter(tab.value)}
            />
          ))}
        </div>
        <div className="w-full sm:w-64">
          <InputGroup size="md">
            <Icon icon={SearchOutline} tint="placeholder" />
            <Input
              size="md"
              type="text"
              placeholder={pt("active_cycles.search_placeholder")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </InputGroup>
        </div>
      </div>

      {/* Cycles grid */}
      {isLoading && cycles.length === 0 ? (
        <div className="rounded-xl border border-subtle bg-layer-2 p-10 text-center text-body-sm-regular text-tertiary">
          {pt("active_cycles.loading")}
        </div>
      ) : cycles.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-subtle bg-layer-2 p-12 text-center">
          <CyclesOutline className="size-8 rotate-180 text-tertiary" />
          <h4 className="text-body-md-semibold text-primary">{pt("active_cycles.empty_title")}</h4>
          <p className="max-w-md text-body-xs-regular text-tertiary">{pt("active_cycles.empty_description")}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {cycles.map((cycle) => (
            <ActiveCycleCard key={cycle.id} workspaceSlug={slug} cycle={cycle} />
          ))}
        </div>
      )}
    </div>
  );
});

export function WorkspaceActiveCyclesProBadge() {
  const { pt } = useProTranslation();
  return <Badge variant="brand" size="xs" label={pt("pro.badge")} />;
}
