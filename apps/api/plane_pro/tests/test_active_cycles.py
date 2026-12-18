# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import timedelta

import pytest
from django.utils import timezone

from plane.db.models import Cycle, CycleIssue, State

from plane_pro.views.active_cycles import compute_completion_percentage, compute_cycle_status


@pytest.mark.unit
def test_compute_cycle_status_variants():
    now = timezone.now()
    assert compute_cycle_status(None, None, now) == "DRAFT"
    assert compute_cycle_status(now - timedelta(days=2), now + timedelta(days=5), now) == "CURRENT"
    assert compute_cycle_status(now + timedelta(days=2), now + timedelta(days=9), now) == "UPCOMING"
    assert compute_cycle_status(now - timedelta(days=10), now - timedelta(days=1), now) == "COMPLETED"


@pytest.mark.unit
def test_compute_completion_percentage_excludes_cancelled():
    assert compute_completion_percentage(0, 0, 0) == 0
    assert compute_completion_percentage(5, 0, 5) == 0
    assert compute_completion_percentage(10, 4, 2) == 50
    assert compute_completion_percentage(4, 4, 0) == 100


@pytest.mark.contract
@pytest.mark.django_db
def test_workspace_active_cycles_aggregation(create_user, create_workspace, create_project, create_issue, client):
    user = create_user()
    workspace = create_workspace(user=user)
    project = create_project(workspace=workspace, user=user)
    project.cycle_view = True
    project.save(update_fields=["cycle_view"])

    now = timezone.now()
    active_cycle = Cycle.objects.create(
        name="Sprint 12",
        project=project,
        workspace=workspace,
        owned_by=user,
        start_date=now - timedelta(days=2),
        end_date=now + timedelta(days=5),
    )
    Cycle.objects.create(
        name="Sprint 13 (Upcoming)",
        project=project,
        workspace=workspace,
        owned_by=user,
        start_date=now + timedelta(days=6),
        end_date=now + timedelta(days=14),
    )

    done_state = State.objects.create(
        name="Done",
        color="#22c55e",
        group="completed",
        project=project,
        workspace=workspace,
    )
    in_progress_state = State.objects.create(
        name="In Progress",
        color="#f59e0b",
        group="started",
        project=project,
        workspace=workspace,
    )

    issue_done = create_issue(project=project, workspace=workspace, user=user, state=done_state)
    issue_urgent = create_issue(
        project=project,
        workspace=workspace,
        user=user,
        state=in_progress_state,
        priority="urgent",
        target_date=(now - timedelta(days=1)).date(),
    )
    CycleIssue.objects.create(cycle=active_cycle, issue=issue_done, project=project, workspace=workspace)
    CycleIssue.objects.create(cycle=active_cycle, issue=issue_urgent, project=project, workspace=workspace)

    client.force_login(user)

    resp = client.get(f"/api/workspaces/{workspace.slug}/active-cycles/")
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["summary"]["total_active_cycles"] == 1
    assert payload["summary"]["total_issues"] == 2
    assert payload["summary"]["completed_issues"] == 1
    assert payload["summary"]["overdue_issues"] == 1
    assert payload["summary"]["overall_completion_percentage"] == 50

    cycle_row = payload["results"][0]
    assert cycle_row["id"] == str(active_cycle.id)
    assert cycle_row["high_priority_issues"] == 1

    # Drill-down summary
    detail_resp = client.get(f"/api/workspaces/{workspace.slug}/active-cycles/{active_cycle.id}/summary/")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert len(detail["attention_issues"]) == 1
    assert detail["attention_issues"][0]["id"] == str(issue_urgent.id)
    assert detail["attention_issues"][0]["is_overdue"] is True
