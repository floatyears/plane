# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from __future__ import annotations

from collections import defaultdict
from datetime import datetime
from typing import Any

from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission, visible_issue_q
from plane.app.views.base import BaseAPIView
from plane.db.models import Cycle, CycleIssue, Issue, ProjectMember


def compute_cycle_status(
    start_date: datetime | None,
    end_date: datetime | None,
    now: datetime,
) -> str:
    if start_date is None and end_date is None:
        return "DRAFT"
    if start_date is not None and end_date is not None and start_date <= now <= end_date:
        return "CURRENT"
    if start_date is not None and start_date > now:
        return "UPCOMING"
    if end_date is not None and end_date < now:
        return "COMPLETED"
    return "DRAFT"


def compute_completion_percentage(total_issues: int, completed_issues: int, cancelled_issues: int) -> int:
    effective_total = max(0, total_issues - cancelled_issues)
    if effective_total == 0:
        return 0
    return min(100, max(0, round((completed_issues / effective_total) * 100)))


def _serialize_user_lite(user) -> dict[str, Any] | None:
    if user is None:
        return None
    return {
        "id": str(user.id),
        "first_name": user.first_name,
        "last_name": user.last_name,
        "display_name": user.display_name,
        "avatar_url": getattr(user, "avatar_url", None),
    }


def _serialize_project_lite(project) -> dict[str, Any]:
    return {
        "id": str(project.id),
        "name": project.name,
        "identifier": project.identifier,
        "logo_props": project.logo_props,
    }


class WorkspaceActiveCyclesEndpoint(BaseAPIView):
    """Aggregate active (or upcoming/all) cycles across all accessible projects in a workspace."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        now = timezone.now()
        today = now.date()
        status_filter = (request.GET.get("status") or "current").strip().lower()
        project_id_filter = (request.GET.get("project_id") or "").strip()
        search_query = (request.GET.get("search") or "").strip()

        accessible_project_ids = ProjectMember.objects.filter(
            workspace__slug=slug,
            member=request.user,
            is_active=True,
            project__archived_at__isnull=True,
            project__cycle_view=True,
        ).values_list("project_id", flat=True)

        cycles_qs = (
            Cycle.objects.filter(
                workspace__slug=slug,
                project_id__in=accessible_project_ids,
                archived_at__isnull=True,
            )
            .select_related("project", "owned_by")
            .order_by("end_date", "-created_at")
        )

        if project_id_filter:
            cycles_qs = cycles_qs.filter(project_id=project_id_filter)

        if search_query:
            cycles_qs = cycles_qs.filter(
                Q(name__icontains=search_query)
                | Q(project__name__icontains=search_query)
                | Q(project__identifier__icontains=search_query)
            )

        if status_filter == "current":
            cycles_qs = cycles_qs.filter(start_date__lte=now, end_date__gte=now)
        elif status_filter == "upcoming":
            cycles_qs = cycles_qs.filter(start_date__gt=now)
        elif status_filter == "completed":
            cycles_qs = cycles_qs.filter(end_date__lt=now)
        else:
            # "all" -> include active and upcoming dated cycles by default
            cycles_qs = cycles_qs.filter(start_date__isnull=False, end_date__isnull=False)

        cycles = list(cycles_qs)
        cycle_ids = [cycle.id for cycle in cycles]

        # Collect visible cycle issues once to avoid N+1 queries and enforce guest visibility.
        visible_issues = Issue.objects.filter(
            visible_issue_q(request.user),
            workspace__slug=slug,
            archived_at__isnull=True,
            is_draft=False,
        )

        cycle_issue_rows = (
            CycleIssue.objects.filter(
                cycle_id__in=cycle_ids,
                issue_id__in=visible_issues.values("id"),
            )
            .select_related("issue", "issue__state")
            .prefetch_related("issue__assignees")
        )

        stats_by_cycle: dict[Any, dict[str, Any]] = {
            cycle.id: {
                "total_issues": 0,
                "completed_issues": 0,
                "started_issues": 0,
                "unstarted_issues": 0,
                "backlog_issues": 0,
                "cancelled_issues": 0,
                "high_priority_issues": 0,
                "overdue_issues": 0,
                "assignee_ids": set(),
            }
            for cycle in cycles
        }

        seen_issue_per_cycle: set[tuple[Any, Any]] = set()
        for link in cycle_issue_rows:
            pair = (link.cycle_id, link.issue_id)
            if pair in seen_issue_per_cycle:
                continue
            seen_issue_per_cycle.add(pair)

            bucket = stats_by_cycle[link.cycle_id]
            issue = link.issue
            state_group = issue.state.group if issue.state else "backlog"
            bucket["total_issues"] += 1

            if state_group == "completed":
                bucket["completed_issues"] += 1
            elif state_group == "started":
                bucket["started_issues"] += 1
            elif state_group == "unstarted":
                bucket["unstarted_issues"] += 1
            elif state_group == "cancelled":
                bucket["cancelled_issues"] += 1
            else:
                bucket["backlog_issues"] += 1

            is_open = state_group not in {"completed", "cancelled"}
            if is_open and issue.priority in {"urgent", "high"}:
                bucket["high_priority_issues"] += 1
            if is_open and issue.target_date is not None and issue.target_date < today:
                bucket["overdue_issues"] += 1

            for assignee in issue.assignees.all():
                bucket["assignee_ids"].add(str(assignee.id))

        results: list[dict[str, Any]] = []
        summary_totals = {
            "total_active_cycles": len(cycles),
            "project_ids": set(),
            "total_issues": 0,
            "completed_issues": 0,
            "started_issues": 0,
            "unstarted_issues": 0,
            "backlog_issues": 0,
            "cancelled_issues": 0,
            "high_priority_issues": 0,
            "overdue_issues": 0,
        }

        for cycle in cycles:
            bucket = stats_by_cycle[cycle.id]
            completion_pct = compute_completion_percentage(
                bucket["total_issues"],
                bucket["completed_issues"],
                bucket["cancelled_issues"],
            )
            days_remaining: int | None = None
            if cycle.end_date is not None:
                days_remaining = max(0, (cycle.end_date.date() - today).days)

            cycle_status = compute_cycle_status(cycle.start_date, cycle.end_date, now)

            summary_totals["project_ids"].add(str(cycle.project_id))
            for key in (
                "total_issues",
                "completed_issues",
                "started_issues",
                "unstarted_issues",
                "backlog_issues",
                "cancelled_issues",
                "high_priority_issues",
                "overdue_issues",
            ):
                summary_totals[key] += bucket[key]

            results.append(
                {
                    "id": str(cycle.id),
                    "workspace_id": str(cycle.workspace_id),
                    "project_id": str(cycle.project_id),
                    "project_detail": _serialize_project_lite(cycle.project),
                    "name": cycle.name,
                    "description": cycle.description,
                    "start_date": cycle.start_date.isoformat() if cycle.start_date else None,
                    "end_date": cycle.end_date.isoformat() if cycle.end_date else None,
                    "status": cycle_status,
                    "days_remaining": days_remaining,
                    "owned_by_id": str(cycle.owned_by_id) if cycle.owned_by_id else None,
                    "owned_by_detail": _serialize_user_lite(cycle.owned_by),
                    "total_issues": bucket["total_issues"],
                    "completed_issues": bucket["completed_issues"],
                    "started_issues": bucket["started_issues"],
                    "unstarted_issues": bucket["unstarted_issues"],
                    "backlog_issues": bucket["backlog_issues"],
                    "cancelled_issues": bucket["cancelled_issues"],
                    "high_priority_issues": bucket["high_priority_issues"],
                    "overdue_issues": bucket["overdue_issues"],
                    "completion_percentage": completion_pct,
                    "assignee_ids": sorted(bucket["assignee_ids"]),
                }
            )

        overall_completion = compute_completion_percentage(
            summary_totals["total_issues"],
            summary_totals["completed_issues"],
            summary_totals["cancelled_issues"],
        )

        return Response(
            {
                "summary": {
                    "total_active_cycles": summary_totals["total_active_cycles"],
                    "total_projects": len(summary_totals["project_ids"]),
                    "total_issues": summary_totals["total_issues"],
                    "completed_issues": summary_totals["completed_issues"],
                    "started_issues": summary_totals["started_issues"],
                    "unstarted_issues": summary_totals["unstarted_issues"],
                    "backlog_issues": summary_totals["backlog_issues"],
                    "cancelled_issues": summary_totals["cancelled_issues"],
                    "high_priority_issues": summary_totals["high_priority_issues"],
                    "overdue_issues": summary_totals["overdue_issues"],
                    "overall_completion_percentage": overall_completion,
                },
                "results": results,
            },
            status=status.HTTP_200_OK,
        )


class WorkspaceActiveCycleDetailSummaryEndpoint(BaseAPIView):
    """Drill-down snapshot for one cycle: high-priority/overdue items and assignee distribution."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug, cycle_id):
        cycle = (
            Cycle.objects.filter(
                pk=cycle_id,
                workspace__slug=slug,
                archived_at__isnull=True,
                project__archived_at__isnull=True,
            )
            .select_related("project")
            .first()
        )
        if cycle is None:
            return Response({"error": "Cycle not found."}, status=status.HTTP_404_NOT_FOUND)

        has_project_access = ProjectMember.objects.filter(
            workspace__slug=slug,
            project_id=cycle.project_id,
            member=request.user,
            is_active=True,
        ).exists()
        if not has_project_access:
            return Response(
                {"error": "You don't have the required permissions."},
                status=status.HTTP_403_FORBIDDEN,
            )

        today = timezone.now().date()
        visible_issues = Issue.objects.filter(
            visible_issue_q(request.user),
            workspace__slug=slug,
            project_id=cycle.project_id,
            archived_at__isnull=True,
            is_draft=False,
        )

        cycle_links = (
            CycleIssue.objects.filter(
                cycle_id=cycle.id,
                issue_id__in=visible_issues.values("id"),
            )
            .select_related("issue", "issue__state")
            .prefetch_related("issue__assignees")
        )

        attention_issues: list[dict[str, Any]] = []
        assignee_stats: dict[str, dict[str, Any]] = {}
        assignee_counts: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "completed": 0})
        seen_ids: set[Any] = set()

        for link in cycle_links:
            issue = link.issue
            if issue.id in seen_ids:
                continue
            seen_ids.add(issue.id)

            state_group = issue.state.group if issue.state else "backlog"
            is_open = state_group not in {"completed", "cancelled"}
            is_overdue = is_open and issue.target_date is not None and issue.target_date < today
            is_high_priority = is_open and issue.priority in {"urgent", "high"}

            if is_overdue or is_high_priority:
                attention_issues.append(
                    {
                        "id": str(issue.id),
                        "sequence_id": issue.sequence_id,
                        "identifier": f"{cycle.project.identifier}-{issue.sequence_id}",
                        "name": issue.name,
                        "priority": issue.priority,
                        "target_date": issue.target_date.isoformat() if issue.target_date else None,
                        "is_overdue": is_overdue,
                        "state_name": issue.state.name if issue.state else None,
                        "state_color": issue.state.color if issue.state else None,
                        "state_group": state_group,
                    }
                )

            for assignee in issue.assignees.all():
                uid = str(assignee.id)
                if uid not in assignee_stats:
                    assignee_stats[uid] = _serialize_user_lite(assignee) or {"id": uid}
                assignee_counts[uid]["total"] += 1
                if state_group == "completed":
                    assignee_counts[uid]["completed"] += 1

        # Sort attention issues: overdue first, then urgent before high
        priority_rank = {"urgent": 0, "high": 1, "medium": 2, "low": 3, "none": 4}
        attention_issues.sort(
            key=lambda item: (
                0 if item["is_overdue"] else 1,
                priority_rank.get(item["priority"] or "none", 4),
                item["target_date"] or "9999-12-31",
            )
        )

        assignees = [
            {
                **assignee_stats[uid],
                "total_issues": counts["total"],
                "completed_issues": counts["completed"],
                "completion_percentage": compute_completion_percentage(counts["total"], counts["completed"], 0),
            }
            for uid, counts in sorted(assignee_counts.items(), key=lambda pair: -pair[1]["total"])
        ]

        return Response(
            {
                "cycle_id": str(cycle.id),
                "project_id": str(cycle.project_id),
                "attention_issues": attention_issues[:20],
                "assignees": assignees[:20],
            },
            status=status.HTTP_200_OK,
        )
