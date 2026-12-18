# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Tests for the isolated Plane Pro Time Tracking (Worklog) module.

Run with:
    docker compose -f docker-compose-test.yml run --rm api-tests \
      pytest -o DJANGO_SETTINGS_MODULE=plane_pro.settings.test plane_pro/tests/test_worklog.py
"""

import pytest
from django.apps import apps
from django.core.exceptions import ValidationError

from plane_pro.models.worklog import IssueWorklog, MAX_WORKLOG_DURATION_MINUTES
from plane_pro.serializers.worklog import IssueWorklogWriteSerializer


@pytest.mark.unit
def test_plane_pro_app_label_is_outside_plane_namespace():
    """plane_pro must not start with 'plane.' so upstream migrations_lockfile.txt stays untouched."""
    config = apps.get_app_config("plane_pro")
    assert config.name == "plane_pro"
    assert not config.name.startswith("plane.")


@pytest.mark.unit
@pytest.mark.parametrize("duration", [1, 30, 120, MAX_WORKLOG_DURATION_MINUTES])
def test_worklog_write_serializer_accepts_valid_duration(duration):
    serializer = IssueWorklogWriteSerializer(data={"duration": duration, "description": "  Worked on API  "})
    assert serializer.is_valid(), serializer.errors
    assert serializer.validated_data["duration"] == duration
    assert serializer.validated_data["description"] == "Worked on API"


@pytest.mark.unit
@pytest.mark.parametrize("duration", [0, -15, MAX_WORKLOG_DURATION_MINUTES + 1, "abc"])
def test_worklog_write_serializer_rejects_invalid_duration(duration):
    serializer = IssueWorklogWriteSerializer(data={"duration": duration})
    assert not serializer.is_valid()
    assert "duration" in serializer.errors


@pytest.mark.unit
def test_worklog_model_validates_duration_bounds():
    worklog = IssueWorklog(duration=0)
    with pytest.raises(ValidationError) as exc_info:
        worklog.clean_fields(exclude=["issue", "project", "workspace", "logged_by", "created_by", "updated_by"])
    assert "duration" in exc_info.value.message_dict


@pytest.mark.contract
@pytest.mark.django_db
def test_worklog_crud_and_project_toggle(create_user, create_workspace, create_project, create_issue, client):
    user = create_user()
    workspace = create_workspace(user=user)
    project = create_project(workspace=workspace, user=user)
    issue = create_issue(project=project, workspace=workspace, user=user)

    client.force_login(user)
    base_url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/issues/{issue.id}/worklogs/"

    # Disabled by default -> POST rejected with 400
    resp = client.post(base_url, {"duration": 45, "description": "Initial pass"}, content_type="application/json")
    assert resp.status_code == 400

    # Enable time tracking on the project (reusing CE's existing field)
    project.is_time_tracking_enabled = True
    project.save(update_fields=["is_time_tracking_enabled"])

    # Create
    resp = client.post(base_url, {"duration": 90, "description": "Built API"}, content_type="application/json")
    assert resp.status_code == 201
    created = resp.json()
    assert created["duration"] == 90
    assert created["description"] == "Built API"
    worklog_id = created["id"]

    # List + total aggregation
    resp = client.get(base_url)
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["total_duration"] == 90
    assert payload["count"] == 1
    assert payload["is_time_tracking_enabled"] is True

    # Update
    detail_url = f"{base_url}{worklog_id}/"
    resp = client.patch(detail_url, {"duration": 120}, content_type="application/json")
    assert resp.status_code == 200
    assert resp.json()["duration"] == 120

    # Project summary
    summary_url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/total-worklogs/"
    resp = client.get(summary_url)
    assert resp.status_code == 200
    assert resp.json()["total_duration"] == 120

    # Soft delete
    resp = client.delete(detail_url)
    assert resp.status_code == 204
    assert IssueWorklog.objects.filter(pk=worklog_id).count() == 0
    assert IssueWorklog.all_objects.filter(pk=worklog_id).count() == 1
