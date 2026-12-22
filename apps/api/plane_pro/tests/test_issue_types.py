# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import pytest

from plane.db.models.issue_type import IssueType, ProjectIssueType


@pytest.mark.contract
@pytest.mark.django_db
def test_project_work_item_types_and_epics_lifecycle(
    create_user, create_workspace, create_project, create_issue, client
):
    user = create_user()
    workspace = create_workspace(user=user)
    project = create_project(workspace=workspace, user=user)
    project.is_issue_type_enabled = True
    project.save(update_fields=["is_issue_type_enabled"])

    client.force_login(user)
    types_url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/work-item-types/"

    # GET auto-seeds default 需求, Bug, 任务, and 史诗 types when enabled
    resp = client.get(types_url)
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["is_issue_type_enabled"] is True
    names = {item["name"] for item in payload["results"]}
    assert {"需求", "Bug", "任务", "史诗"}.issubset(names)

    # Create a custom work item type
    create_resp = client.post(
        types_url,
        {
            "name": "Feature Request",
            "description": "Customer enhancement",
            "logo_props": {"color": "#10b981"},
            "is_epic": False,
        },
        content_type="application/json",
    )
    assert create_resp.status_code == 201
    custom_type_id = create_resp.json()["id"]

    # Assign custom type to an existing issue
    issue = create_issue(project=project, workspace=workspace, user=user)
    assign_url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/issues/{issue.id}/work-item-type/"
    assign_resp = client.patch(assign_url, {"type_id": custom_type_id}, content_type="application/json")
    assert assign_resp.status_code == 200
    assert assign_resp.json()["type_id"] == custom_type_id

    # Create an Epic and attach the issue as a child work item
    epics_url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/epics/"
    epic_resp = client.post(
        epics_url,
        {"name": "Q4 Platform Upgrade", "priority": "high"},
        content_type="application/json",
    )
    assert epic_resp.status_code == 201
    epic_id = epic_resp.json()["id"]

    issue.parent_id = epic_id
    issue.save(update_fields=["parent"])

    list_epics = client.get(epics_url)
    assert list_epics.status_code == 200
    epics_payload = list_epics.json()
    assert epics_payload["count"] == 1
    assert epics_payload["results"][0]["id"] == epic_id
    assert epics_payload["results"][0]["sub_issues_count"] == 1

    # Delete custom type clears issue.type and soft-deletes links cleanly
    del_resp = client.delete(f"{types_url}{custom_type_id}/")
    assert del_resp.status_code == 204
    issue.refresh_from_db()
    assert issue.type_id is None
    assert ProjectIssueType.objects.filter(project=project, issue_type_id=custom_type_id).count() == 0
    assert IssueType.objects.filter(pk=custom_type_id).count() == 0


@pytest.mark.contract
@pytest.mark.django_db
def test_v1_public_work_item_types_list_with_api_key(create_user, create_workspace, create_project, client):
    from plane.db.models import APIToken

    user = create_user()
    workspace = create_workspace(user=user)
    project = create_project(workspace=workspace, user=user)
    project.is_issue_type_enabled = True
    project.save(update_fields=["is_issue_type_enabled"])

    api_token = APIToken.objects.create(
        user=user,
        workspace=workspace,
        label="smartsheet-sync-test",
    )

    v1_url = f"/api/v1/workspaces/{workspace.slug}/projects/{project.id}/work-item-types/"
    unauth = client.get(v1_url)
    assert unauth.status_code in (401, 403)

    resp = client.get(v1_url, HTTP_X_API_KEY=api_token.token)
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["is_issue_type_enabled"] is True
    names = {item["name"] for item in payload["results"]}
    assert {"需求", "Bug", "任务", "史诗"}.issubset(names)
