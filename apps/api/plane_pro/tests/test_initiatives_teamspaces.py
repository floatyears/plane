# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import pytest

from plane.db.models import State
from plane_pro.models.initiative import Initiative
from plane_pro.models.teamspace import Teamspace


@pytest.mark.contract
@pytest.mark.django_db
def test_initiatives_and_teamspaces_lifecycle(create_user, create_workspace, create_project, create_issue, client):
    user = create_user()
    workspace = create_workspace(user=user)
    project = create_project(workspace=workspace, user=user)
    done_state = State.objects.create(
        name="Done", color="#22c55e", group="completed", project=project, workspace=workspace
    )
    create_issue(project=project, workspace=workspace, user=user, state=done_state)
    client.force_login(user)

    # Initiatives CRUD + project progress rollup
    init_url = f"/api/workspaces/{workspace.slug}/initiatives/"
    create_init = client.post(
        init_url,
        {
            "name": "2026 Enterprise Readiness",
            "state": "ACTIVE",
            "project_ids": [str(project.id)],
        },
        content_type="application/json",
    )
    assert create_init.status_code == 201
    init_data = create_init.json()
    assert init_data["completion_percentage"] == 100
    assert init_data["project_ids"] == [str(project.id)]
    init_id = init_data["id"]

    patch_init = client.patch(
        f"{init_url}{init_id}/",
        {"state": "COMPLETED"},
        content_type="application/json",
    )
    assert patch_init.status_code == 200
    assert patch_init.json()["state"] == "COMPLETED"

    del_init = client.delete(f"{init_url}{init_id}/")
    assert del_init.status_code == 204
    assert Initiative.objects.filter(pk=init_id).count() == 0

    # Teamspaces CRUD + member & project linking
    ts_url = f"/api/workspaces/{workspace.slug}/teamspaces/"
    create_ts = client.post(
        ts_url,
        {
            "name": "Core Platform Team",
            "description": "Owns API and infrastructure",
            "is_private": True,
            "project_ids": [str(project.id)],
        },
        content_type="application/json",
    )
    assert create_ts.status_code == 201
    ts_data = create_ts.json()
    assert ts_data["member_count"] == 1
    assert ts_data["project_count"] == 1
    ts_id = ts_data["id"]

    del_ts = client.delete(f"{ts_url}{ts_id}/")
    assert del_ts.status_code == 204
    assert Teamspace.objects.filter(pk=ts_id).count() == 0
