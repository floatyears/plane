# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Root URL configuration for Plane Pro.

Pro endpoints are registered BEFORE delegating to upstream ``plane.urls`` so
we can add new routes (or cleanly override specific upstream routes) without
ever modifying ``plane/urls.py``.
"""

from django.urls import include, path

from plane_pro.views import (
    IssueCustomPropertyValuesEndpoint,
    IssueWorkItemTypeAssignEndpoint,
    IssueWorklogDetailEndpoint,
    IssueWorklogListCreateEndpoint,
    ProCapabilitiesEndpoint,
    ProjectCustomPropertyDetailEndpoint,
    ProjectCustomPropertyListCreateEndpoint,
    ProjectEpicsListCreateEndpoint,
    ProjectIssueTypeDetailEndpoint,
    ProjectIssueTypeListCreateEndpoint,
    PublicProjectIssueTypeListEndpoint,
    ProjectWorklogSummaryEndpoint,
    WorkspaceActiveCycleDetailSummaryEndpoint,
    WorkspaceActiveCyclesEndpoint,
    WorkspaceInitiativeDetailEndpoint,
    WorkspaceInitiativeListCreateEndpoint,
    WorkspaceTeamspaceDetailEndpoint,
    WorkspaceTeamspaceListCreateEndpoint,
)

# Preserve upstream custom 404 handler.
handler404 = "plane.app.views.error_404.custom_404_view"

pro_urlpatterns = [
    path(
        "api/pro/capabilities/",
        ProCapabilitiesEndpoint.as_view(),
        name="pro-capabilities",
    ),
    # 1. Time tracking / worklogs
    path(
        "api/workspaces/<str:slug>/projects/<uuid:project_id>/issues/<uuid:issue_id>/worklogs/",
        IssueWorklogListCreateEndpoint.as_view(),
        name="pro-issue-worklogs",
    ),
    path(
        "api/workspaces/<str:slug>/projects/<uuid:project_id>/issues/<uuid:issue_id>/worklogs/<uuid:pk>/",
        IssueWorklogDetailEndpoint.as_view(),
        name="pro-issue-worklog-detail",
    ),
    path(
        "api/workspaces/<str:slug>/projects/<uuid:project_id>/total-worklogs/",
        ProjectWorklogSummaryEndpoint.as_view(),
        name="pro-project-worklogs-summary",
    ),
    # 2. Workspace Active Cycles
    path(
        "api/workspaces/<str:slug>/active-cycles/",
        WorkspaceActiveCyclesEndpoint.as_view(),
        name="pro-workspace-active-cycles",
    ),
    path(
        "api/workspaces/<str:slug>/active-cycles/<uuid:cycle_id>/summary/",
        WorkspaceActiveCycleDetailSummaryEndpoint.as_view(),
        name="pro-workspace-active-cycle-summary",
    ),
    # 3. Work Item Types & Epics
    path(
        "api/v1/workspaces/<str:slug>/projects/<uuid:project_id>/work-item-types/",
        PublicProjectIssueTypeListEndpoint.as_view(http_method_names=["get"]),
        name="pro-v1-project-work-item-types",
    ),
    path(
        "api/workspaces/<str:slug>/projects/<uuid:project_id>/work-item-types/",
        ProjectIssueTypeListCreateEndpoint.as_view(),
        name="pro-project-work-item-types",
    ),
    path(
        "api/workspaces/<str:slug>/projects/<uuid:project_id>/work-item-types/<uuid:pk>/",
        ProjectIssueTypeDetailEndpoint.as_view(),
        name="pro-project-work-item-type-detail",
    ),
    path(
        "api/workspaces/<str:slug>/projects/<uuid:project_id>/issues/<uuid:issue_id>/work-item-type/",
        IssueWorkItemTypeAssignEndpoint.as_view(),
        name="pro-issue-work-item-type-assign",
    ),
    path(
        "api/workspaces/<str:slug>/projects/<uuid:project_id>/epics/",
        ProjectEpicsListCreateEndpoint.as_view(),
        name="pro-project-epics",
    ),
    # 4. Custom Properties
    path(
        "api/workspaces/<str:slug>/projects/<uuid:project_id>/custom-properties/",
        ProjectCustomPropertyListCreateEndpoint.as_view(),
        name="pro-project-custom-properties",
    ),
    path(
        "api/workspaces/<str:slug>/projects/<uuid:project_id>/custom-properties/<uuid:pk>/",
        ProjectCustomPropertyDetailEndpoint.as_view(),
        name="pro-project-custom-property-detail",
    ),
    path(
        "api/workspaces/<str:slug>/projects/<uuid:project_id>/issues/<uuid:issue_id>/custom-properties/",
        IssueCustomPropertyValuesEndpoint.as_view(),
        name="pro-issue-custom-property-values",
    ),
    # 5. Initiatives & Teamspaces
    path(
        "api/workspaces/<str:slug>/initiatives/",
        WorkspaceInitiativeListCreateEndpoint.as_view(),
        name="pro-workspace-initiatives",
    ),
    path(
        "api/workspaces/<str:slug>/initiatives/<uuid:pk>/",
        WorkspaceInitiativeDetailEndpoint.as_view(),
        name="pro-workspace-initiative-detail",
    ),
    path(
        "api/workspaces/<str:slug>/teamspaces/",
        WorkspaceTeamspaceListCreateEndpoint.as_view(),
        name="pro-workspace-teamspaces",
    ),
    path(
        "api/workspaces/<str:slug>/teamspaces/<uuid:pk>/",
        WorkspaceTeamspaceDetailEndpoint.as_view(),
        name="pro-workspace-teamspace-detail",
    ),
]

urlpatterns = [
    *pro_urlpatterns,
    path("", include("plane.urls")),
]
