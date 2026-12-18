# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import pytest
from rest_framework import serializers

from plane_pro.models.custom_property import (
    IssuePropertyDefinition,
    IssuePropertyType,
    IssuePropertyValue,
)
from plane_pro.serializers.custom_property import validate_property_value


@pytest.mark.unit
def test_validate_property_value_all_types():
    num_def = IssuePropertyDefinition(name="Score", property_type=IssuePropertyType.NUMBER)
    assert validate_property_value(num_def, "42") == 42
    assert validate_property_value(num_def, 3.5) == 3.5
    with pytest.raises(serializers.ValidationError):
        validate_property_value(num_def, True)

    date_def = IssuePropertyDefinition(name="Launch", property_type=IssuePropertyType.DATE)
    assert validate_property_value(date_def, "2026-12-18") == "2026-12-18"
    with pytest.raises(serializers.ValidationError):
        validate_property_value(date_def, "2026-99-99")

    url_def = IssuePropertyDefinition(name="Spec", property_type=IssuePropertyType.URL)
    assert validate_property_value(url_def, "https://example.com/spec") == "https://example.com/spec"
    with pytest.raises(serializers.ValidationError):
        validate_property_value(url_def, "javascript:alert(1)")

    select_def = IssuePropertyDefinition(
        name="Tier",
        property_type=IssuePropertyType.SELECT,
        options=[{"id": "p0", "label": "P0", "color": "#ef4444"}],
    )
    assert validate_property_value(select_def, "p0") == "p0"
    with pytest.raises(serializers.ValidationError):
        validate_property_value(select_def, "invalid")


@pytest.mark.contract
@pytest.mark.django_db
def test_custom_properties_crud_and_issue_values(create_user, create_workspace, create_project, create_issue, client):
    user = create_user()
    workspace = create_workspace(user=user)
    project = create_project(workspace=workspace, user=user)
    issue = create_issue(project=project, workspace=workspace, user=user)
    client.force_login(user)

    defs_url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/custom-properties/"
    create_resp = client.post(
        defs_url,
        {
            "name": "Customer Impact",
            "property_type": "SELECT",
            "options": [
                {"id": "low", "label": "Low", "color": "#64748b"},
                {"id": "high", "label": "High", "color": "#ef4444"},
            ],
        },
        content_type="application/json",
    )
    assert create_resp.status_code == 201
    prop_id = create_resp.json()["id"]

    # Assign value to issue
    issue_props_url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/issues/{issue.id}/custom-properties/"
    patch_resp = client.patch(
        issue_props_url,
        {"values": {prop_id: "high"}},
        content_type="application/json",
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["values"][prop_id] == "high"

    # Reject invalid option
    bad_resp = client.patch(
        issue_props_url,
        {"values": {prop_id: "non-existent"}},
        content_type="application/json",
    )
    assert bad_resp.status_code == 400

    # Delete property soft-deletes values too
    del_resp = client.delete(f"{defs_url}{prop_id}/")
    assert del_resp.status_code == 204
    assert IssuePropertyDefinition.objects.filter(pk=prop_id).count() == 0
    assert IssuePropertyValue.objects.filter(property_definition_id=prop_id).count() == 0
