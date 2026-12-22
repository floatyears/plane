# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from __future__ import annotations

from typing import Any

from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response

from plane.api.views.base import BaseAPIView as PublicBaseAPIView
from plane.app.permissions import ROLE, ProjectEntityPermission, allow_permission, visible_issue_q
from plane.app.views.base import BaseAPIView
from plane.db.models import Issue, Project, State
from plane.db.models.issue_type import IssueType, ProjectIssueType
from plane.utils.content_validator import validate_html_content

from plane_pro.serializers.issue_type import (
    EpicCreateSerializer,
    IssueTypeSerializer,
    ProjectIssueTypeWriteSerializer,
)
from plane_pro.views.active_cycles import compute_completion_percentage

DEFAULT_PROJECT_ISSUE_TYPES: tuple[dict[str, Any], ...] = (
    {
        "name": "需求",
        "description": "功能需求、产品优化与日常迭代任务。",
        "logo_props": {"color": "#3b82f6", "icon": "feature"},
        "is_epic": False,
        "is_default": True,
        "level": 0,
    },
    {
        "name": "Bug",
        "description": "缺陷、异常与线上问题修复。",
        "logo_props": {"color": "#ef4444", "icon": "bug"},
        "is_epic": False,
        "is_default": False,
        "level": 0,
    },
    {
        "name": "任务",
        "description": "技术债务、运维与通用执行任务。",
        "logo_props": {"color": "#10b981", "icon": "task"},
        "is_epic": False,
        "is_default": False,
        "level": 0,
    },
    {
        "name": "史诗",
        "description": "跨周期的大型需求或阶段性目标。",
        "logo_props": {"color": "#8b5cf6", "icon": "epic"},
        "is_epic": True,
        "is_default": False,
        "level": 1,
    },
)


def ensure_default_project_issue_types(project: Project) -> list[ProjectIssueType]:
    """Seed baseline work item types (Work Item, Bug, Epic) once when a project has none."""
    existing = list(
        ProjectIssueType.objects.filter(project_id=project.id)
        .select_related("issue_type")
        .order_by("-issue_type__is_epic", "-is_default", "level", "created_at")
    )
    if existing:
        return existing

    created_links: list[ProjectIssueType] = []
    with transaction.atomic():
        # Re-check inside transaction to stay idempotent under concurrent requests.
        if ProjectIssueType.objects.filter(project_id=project.id).exists():
            return list(ProjectIssueType.objects.filter(project_id=project.id).select_related("issue_type"))

        for spec in DEFAULT_PROJECT_ISSUE_TYPES:
            issue_type = IssueType.objects.create(
                workspace=project.workspace,
                name=spec["name"],
                description=spec["description"],
                logo_props=spec["logo_props"],
                is_epic=spec["is_epic"],
                is_default=spec["is_default"],
                is_active=True,
                level=float(spec["level"]),
            )
            link = ProjectIssueType.objects.create(
                project=project,
                workspace=project.workspace,
                issue_type=issue_type,
                level=spec["level"],
                is_default=spec["is_default"],
            )
            created_links.append(link)
    return created_links


def _serialize_project_issue_type(link: ProjectIssueType, issue_count: int = 0) -> dict[str, Any]:
    issue_type = link.issue_type
    return {
        "id": str(issue_type.id),
        "project_issue_type_id": str(link.id),
        "project_id": str(link.project_id),
        "workspace_id": str(link.workspace_id),
        "name": issue_type.name,
        "description": issue_type.description,
        "logo_props": issue_type.logo_props,
        "is_epic": bool(issue_type.is_epic),
        "is_default": bool(link.is_default),
        "is_active": bool(issue_type.is_active),
        "level": int(link.level),
        "issue_count": issue_count,
        "created_at": issue_type.created_at.isoformat() if issue_type.created_at else None,
        "updated_at": issue_type.updated_at.isoformat() if issue_type.updated_at else None,
    }


def _serialize_epic_item(issue: Issue, project: Project, sub_total: int, sub_completed: int) -> dict[str, Any]:
    return {
        "id": str(issue.id),
        "project_id": str(issue.project_id),
        "workspace_id": str(issue.workspace_id),
        "sequence_id": issue.sequence_id,
        "identifier": f"{project.identifier}-{issue.sequence_id}",
        "name": issue.name,
        "priority": issue.priority,
        "start_date": issue.start_date.isoformat() if issue.start_date else None,
        "target_date": issue.target_date.isoformat() if issue.target_date else None,
        "state_id": str(issue.state_id) if issue.state_id else None,
        "state_detail": (
            {
                "id": str(issue.state.id),
                "name": issue.state.name,
                "color": issue.state.color,
                "group": issue.state.group,
            }
            if issue.state
            else None
        ),
        "type_id": str(issue.type_id) if issue.type_id else None,
        "type_detail": IssueTypeSerializer(issue.type).data if issue.type else None,
        "sub_issues_count": sub_total,
        "completed_sub_issues_count": sub_completed,
        "completion_percentage": compute_completion_percentage(sub_total, sub_completed, 0),
        "created_at": issue.created_at.isoformat() if issue.created_at else None,
        "updated_at": issue.updated_at.isoformat() if issue.updated_at else None,
    }


def _build_project_issue_types_response(slug: str, project_id) -> Response:
    project = Project.objects.filter(pk=project_id, workspace__slug=slug).select_related("workspace").first()
    if project is None:
        return Response({"error": "Project not found."}, status=status.HTTP_404_NOT_FOUND)

    if project.is_issue_type_enabled:
        ensure_default_project_issue_types(project)

    links = list(
        ProjectIssueType.objects.filter(
            workspace__slug=slug,
            project_id=project_id,
            issue_type__deleted_at__isnull=True,
        )
        .select_related("issue_type")
        .order_by("-issue_type__is_epic", "-is_default", "level", "issue_type__name")
    )

    counts_by_type = dict(
        Issue.objects.filter(
            workspace__slug=slug,
            project_id=project_id,
            archived_at__isnull=True,
            is_draft=False,
            type_id__in=[link.issue_type_id for link in links],
        )
        .values_list("type_id")
        .annotate(total=Count("id"))
    )

    return Response(
        {
            "is_issue_type_enabled": bool(project.is_issue_type_enabled),
            "results": [_serialize_project_issue_type(link, counts_by_type.get(link.issue_type_id, 0)) for link in links],
        },
        status=status.HTTP_200_OK,
    )


class PublicProjectIssueTypeListEndpoint(PublicBaseAPIView):
    """API-key authenticated endpoint to list project work item types under /api/v1/."""

    permission_classes = [ProjectEntityPermission]

    def get(self, request, slug, project_id):
        return _build_project_issue_types_response(slug, project_id)


class ProjectIssueTypeListCreateEndpoint(BaseAPIView):
    """List and create work item types (including Epics) for a project."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id):
        return _build_project_issue_types_response(slug, project_id)

    @allow_permission([ROLE.ADMIN])
    def post(self, request, slug, project_id):
        project = (
            Project.objects.filter(pk=project_id, workspace__slug=slug, archived_at__isnull=True)
            .select_related("workspace")
            .first()
        )
        if project is None:
            return Response({"error": "Project not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = ProjectIssueTypeWriteSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        validated = serializer.validated_data
        name = validated["name"]

        duplicate_exists = ProjectIssueType.objects.filter(
            workspace__slug=slug,
            project_id=project_id,
            issue_type__name__iexact=name,
            issue_type__deleted_at__isnull=True,
        ).exists()
        if duplicate_exists:
            return Response(
                {"error": "A work item type with this name already exists in this project."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        is_epic = validated["is_epic"]
        is_default = bool(validated["is_default"]) and not is_epic
        level = 1 if is_epic and validated["level"] == 0 else validated["level"]

        with transaction.atomic():
            if is_default:
                ProjectIssueType.objects.filter(project_id=project_id, is_default=True).update(is_default=False)

            issue_type = IssueType.objects.create(
                workspace=project.workspace,
                name=name,
                description=validated["description"],
                logo_props=validated["logo_props"],
                is_epic=is_epic,
                is_default=is_default,
                is_active=validated["is_active"],
                level=float(level),
            )
            link = ProjectIssueType.objects.create(
                project=project,
                workspace=project.workspace,
                issue_type=issue_type,
                level=level,
                is_default=is_default,
            )

        return Response(_serialize_project_issue_type(link, 0), status=status.HTTP_201_CREATED)


class ProjectIssueTypeDetailEndpoint(BaseAPIView):
    """Update or delete a project work item type."""

    def _get_link(self, slug: str, project_id, pk):
        return (
            ProjectIssueType.objects.filter(
                workspace__slug=slug,
                project_id=project_id,
                project__archived_at__isnull=True,
                issue_type__deleted_at__isnull=True,
            )
            .filter(Q(issue_type_id=pk) | Q(pk=pk))
            .select_related("issue_type")
            .first()
        )

    @allow_permission([ROLE.ADMIN])
    def patch(self, request, slug, project_id, pk):
        link = self._get_link(slug, project_id, pk)
        if link is None:
            return Response({"error": "Work item type not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = ProjectIssueTypeWriteSerializer(data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        validated = serializer.validated_data
        issue_type = link.issue_type

        if "name" in validated:
            duplicate_exists = (
                ProjectIssueType.objects.filter(
                    workspace__slug=slug,
                    project_id=project_id,
                    issue_type__name__iexact=validated["name"],
                    issue_type__deleted_at__isnull=True,
                )
                .exclude(pk=link.pk)
                .exists()
            )
            if duplicate_exists:
                return Response(
                    {"error": "A work item type with this name already exists in this project."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            issue_type.name = validated["name"]

        if "description" in validated:
            issue_type.description = validated["description"]
        if "logo_props" in validated:
            issue_type.logo_props = validated["logo_props"]
        if "is_epic" in validated:
            issue_type.is_epic = validated["is_epic"]
            if issue_type.is_epic:
                link.is_default = False
                issue_type.is_default = False
        if "is_active" in validated:
            issue_type.is_active = validated["is_active"]
        if "level" in validated:
            link.level = validated["level"]
            issue_type.level = float(validated["level"])

        with transaction.atomic():
            if validated.get("is_default") is True and not issue_type.is_epic:
                ProjectIssueType.objects.filter(project_id=project_id, is_default=True).exclude(pk=link.pk).update(
                    is_default=False
                )
                link.is_default = True
                issue_type.is_default = True
            elif validated.get("is_default") is False:
                link.is_default = False
                issue_type.is_default = False

            issue_type.save()
            link.save()

        issue_count = Issue.objects.filter(
            workspace__slug=slug,
            project_id=project_id,
            archived_at__isnull=True,
            is_draft=False,
            type_id=issue_type.id,
        ).count()
        return Response(_serialize_project_issue_type(link, issue_count), status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN])
    def delete(self, request, slug, project_id, pk):
        link = self._get_link(slug, project_id, pk)
        if link is None:
            return Response({"error": "Work item type not found."}, status=status.HTTP_404_NOT_FOUND)

        issue_type = link.issue_type
        now = timezone.now()

        with transaction.atomic():
            Issue.objects.filter(
                workspace__slug=slug,
                project_id=project_id,
                type_id=issue_type.id,
            ).update(type=None)

            link.deleted_at = now
            link.save(update_fields=["deleted_at", "updated_at", "updated_by"])

            still_referenced = ProjectIssueType.objects.filter(issue_type_id=issue_type.id).exists()
            if not still_referenced:
                issue_type.deleted_at = now
                issue_type.save(update_fields=["deleted_at", "updated_at", "updated_by"])

        return Response(status=status.HTTP_204_NO_CONTENT)


class IssueWorkItemTypeAssignEndpoint(BaseAPIView):
    """Assign or clear the work item type on a single work item."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def patch(self, request, slug, project_id, issue_id):
        issue = (
            Issue.objects.filter(
                pk=issue_id,
                project_id=project_id,
                workspace__slug=slug,
                project__archived_at__isnull=True,
            )
            .select_related("project")
            .first()
        )
        if issue is None:
            return Response({"error": "Work item not found."}, status=status.HTTP_404_NOT_FOUND)

        if not issue.project.is_issue_type_enabled:
            return Response(
                {"error": "Work item types are not enabled for this project."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        type_id = request.data.get("type_id", None)
        issue_type = None

        if type_id is not None:
            link = (
                ProjectIssueType.objects.filter(
                    workspace__slug=slug,
                    project_id=project_id,
                    issue_type_id=type_id,
                    issue_type__is_active=True,
                    issue_type__deleted_at__isnull=True,
                )
                .select_related("issue_type")
                .first()
            )
            if link is None:
                return Response(
                    {"error": "Selected work item type is not available in this project."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            issue_type = link.issue_type

        issue.type = issue_type
        issue.save(update_fields=["type", "updated_at", "updated_by"])

        return Response(
            {
                "issue_id": str(issue.id),
                "type_id": str(issue.type_id) if issue.type_id else None,
                "type_detail": IssueTypeSerializer(issue_type).data if issue_type else None,
            },
            status=status.HTTP_200_OK,
        )


class ProjectEpicsListCreateEndpoint(BaseAPIView):
    """List and create Epic work items for a project."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id):
        project = Project.objects.filter(pk=project_id, workspace__slug=slug).select_related("workspace").first()
        if project is None:
            return Response({"error": "Project not found."}, status=status.HTTP_404_NOT_FOUND)

        if project.is_issue_type_enabled:
            ensure_default_project_issue_types(project)

        epic_link = (
            ProjectIssueType.objects.filter(
                workspace__slug=slug,
                project_id=project_id,
                issue_type__is_epic=True,
                issue_type__is_active=True,
                issue_type__deleted_at__isnull=True,
            )
            .select_related("issue_type")
            .first()
        )

        search_query = (request.GET.get("search") or "").strip()
        state_group = (request.GET.get("state_group") or "").strip().lower()

        epics_qs = (
            Issue.objects.filter(
                visible_issue_q(request.user),
                workspace__slug=slug,
                project_id=project_id,
                archived_at__isnull=True,
                is_draft=False,
                type__is_epic=True,
            )
            .select_related("state", "type")
            .order_by("-created_at")
        )

        if search_query:
            epics_qs = epics_qs.filter(name__icontains=search_query)
        if state_group:
            epics_qs = epics_qs.filter(state__group=state_group)

        epics = list(epics_qs)
        epic_ids = [epic.id for epic in epics]

        sub_stats = (
            Issue.objects.filter(
                visible_issue_q(request.user),
                workspace__slug=slug,
                project_id=project_id,
                archived_at__isnull=True,
                is_draft=False,
                parent_id__in=epic_ids,
            )
            .values("parent_id")
            .annotate(
                total=Count("id"),
                completed=Count("id", filter=Q(state__group="completed")),
            )
        )
        sub_stats_by_parent = {row["parent_id"]: (row["total"], row["completed"]) for row in sub_stats}

        results = [
            _serialize_epic_item(epic, project, *sub_stats_by_parent.get(epic.id, (0, 0)))
            for epic in epics
        ]

        return Response(
            {
                "is_issue_type_enabled": bool(project.is_issue_type_enabled),
                "epic_type_id": str(epic_link.issue_type_id) if epic_link else None,
                "count": len(results),
                "results": results,
            },
            status=status.HTTP_200_OK,
        )

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def post(self, request, slug, project_id):
        project = (
            Project.objects.filter(pk=project_id, workspace__slug=slug, archived_at__isnull=True)
            .select_related("workspace", "default_state")
            .first()
        )
        if project is None:
            return Response({"error": "Project not found."}, status=status.HTTP_404_NOT_FOUND)

        if not project.is_issue_type_enabled:
            return Response(
                {"error": "Work item types & Epics are not enabled for this project."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = EpicCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        validated = serializer.validated_data

        # Ensure baseline types exist and resolve an active Epic type
        ensure_default_project_issue_types(project)
        requested_type_id = validated.get("type_id")
        epic_links_qs = ProjectIssueType.objects.filter(
            workspace__slug=slug,
            project_id=project_id,
            issue_type__is_epic=True,
            issue_type__is_active=True,
            issue_type__deleted_at__isnull=True,
        ).select_related("issue_type")

        if requested_type_id:
            epic_link = epic_links_qs.filter(issue_type_id=requested_type_id).first()
            if epic_link is None:
                return Response(
                    {"error": "Selected type is not an active Epic type in this project."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        else:
            epic_link = epic_links_qs.first()
            if epic_link is None:
                return Response(
                    {"error": "No active Epic work item type is configured in this project."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        # Resolve state strictly within the project
        state = None
        if validated.get("state_id"):
            state = State.objects.filter(pk=validated["state_id"], project_id=project_id).first()
            if state is None:
                return Response({"error": "Invalid state for this project."}, status=status.HTTP_400_BAD_REQUEST)
        else:
            state = (
                project.default_state
                or State.objects.filter(project_id=project_id, default=True).first()
                or State.objects.filter(project_id=project_id).order_by("sequence").first()
            )

        raw_html = validated.get("description_html") or "<p></p>"
        is_valid_html, _err_msg, sanitized_html = validate_html_content(str(raw_html))
        if not is_valid_html:
            return Response({"error": "Invalid description HTML content."}, status=status.HTTP_400_BAD_REQUEST)

        epic = Issue.objects.create(
            project=project,
            workspace=project.workspace,
            name=validated["name"],
            description_html=sanitized_html if sanitized_html is not None else raw_html,
            priority=validated.get("priority", "none"),
            start_date=validated.get("start_date"),
            target_date=validated.get("target_date"),
            state=state,
            type=epic_link.issue_type,
        )
        epic = Issue.objects.select_related("state", "type").get(pk=epic.pk)
        return Response(_serialize_epic_item(epic, project, 0, 0), status=status.HTTP_201_CREATED)
