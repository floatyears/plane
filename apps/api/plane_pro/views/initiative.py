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

from plane.app.permissions import ROLE, allow_permission, visible_issue_q
from plane.app.views.base import BaseAPIView
from plane.db.models import Issue, Project, ProjectMember, Workspace, WorkspaceMember

from plane_pro.models.initiative import Initiative, InitiativeEpic, InitiativeProject, InitiativeState
from plane_pro.serializers.initiative import InitiativeWriteSerializer
from plane_pro.views.active_cycles import compute_completion_percentage


def _serialize_user(user) -> dict[str, Any] | None:
    if user is None:
        return None
    return {
        "id": str(user.id),
        "first_name": user.first_name,
        "last_name": user.last_name,
        "display_name": user.display_name,
        "avatar_url": getattr(user, "avatar_url", None),
    }


def _sync_initiative_links(initiative: Initiative, workspace: Workspace, project_ids=None, epic_ids=None) -> None:
    now = timezone.now()

    if project_ids is not None:
        valid_projects = list(
            Project.objects.filter(
                workspace_id=workspace.id,
                pk__in=project_ids,
                archived_at__isnull=True,
            ).values_list("id", flat=True)
        )
        valid_set = set(valid_projects)
        existing_links = list(InitiativeProject.objects.filter(initiative_id=initiative.id))
        existing_set = {link.project_id for link in existing_links}

        for link in existing_links:
            if link.project_id not in valid_set:
                link.deleted_at = now
                link.save(update_fields=["deleted_at", "updated_at", "updated_by"])

        for pid in valid_set - existing_set:
            InitiativeProject.objects.create(workspace=workspace, initiative=initiative, project_id=pid)

    if epic_ids is not None:
        valid_epics = list(
            Issue.objects.filter(
                workspace_id=workspace.id,
                pk__in=epic_ids,
                archived_at__isnull=True,
                type__is_epic=True,
            ).values_list("id", flat=True)
        )
        valid_epic_set = set(valid_epics)
        existing_epic_links = list(InitiativeEpic.objects.filter(initiative_id=initiative.id))
        existing_epic_set = {link.epic_id for link in existing_epic_links}

        for link in existing_epic_links:
            if link.epic_id not in valid_epic_set:
                link.deleted_at = now
                link.save(update_fields=["deleted_at", "updated_at", "updated_by"])

        for eid in valid_epic_set - existing_epic_set:
            InitiativeEpic.objects.create(workspace=workspace, initiative=initiative, epic_id=eid)


def _serialize_initiatives(initiatives: list[Initiative], user, slug: str) -> list[dict[str, Any]]:
    init_ids = [item.id for item in initiatives]
    if not init_ids:
        return []

    accessible_project_ids = set(
        ProjectMember.objects.filter(
            workspace__slug=slug,
            member=user,
            is_active=True,
            project__archived_at__isnull=True,
        ).values_list("project_id", flat=True)
    )

    project_links = list(
        InitiativeProject.objects.filter(
            initiative_id__in=init_ids,
            project_id__in=accessible_project_ids,
        ).select_related("project")
    )
    epic_links = list(
        InitiativeEpic.objects.filter(
            initiative_id__in=init_ids,
            epic__project_id__in=accessible_project_ids,
            epic__archived_at__isnull=True,
        ).select_related("epic", "epic__project", "epic__state")
    )

    linked_project_ids = {link.project_id for link in project_links}
    issue_stats_by_project: dict[Any, tuple[int, int]] = {}
    if linked_project_ids:
        rows = (
            Issue.objects.filter(
                visible_issue_q(user),
                workspace__slug=slug,
                project_id__in=linked_project_ids,
                archived_at__isnull=True,
                is_draft=False,
            )
            .values("project_id")
            .annotate(
                total=Count("id"),
                completed=Count("id", filter=Q(state__group="completed")),
            )
        )
        issue_stats_by_project = {row["project_id"]: (row["total"], row["completed"]) for row in rows}

    projects_by_init: dict[Any, list[dict[str, Any]]] = {iid: [] for iid in init_ids}
    project_ids_by_init: dict[Any, list[Any]] = {iid: [] for iid in init_ids}
    for link in project_links:
        project_ids_by_init[link.initiative_id].append(link.project_id)
        projects_by_init[link.initiative_id].append(
            {
                "id": str(link.project.id),
                "name": link.project.name,
                "identifier": link.project.identifier,
                "logo_props": link.project.logo_props,
            }
        )

    epics_by_init: dict[Any, list[dict[str, Any]]] = {iid: [] for iid in init_ids}
    for link in epic_links:
        epics_by_init[link.initiative_id].append(
            {
                "id": str(link.epic.id),
                "project_id": str(link.epic.project_id),
                "identifier": f"{link.epic.project.identifier}-{link.epic.sequence_id}",
                "name": link.epic.name,
                "state_group": link.epic.state.group if link.epic.state else None,
            }
        )

    serialized: list[dict[str, Any]] = []
    for item in initiatives:
        total_issues = 0
        completed_issues = 0
        for pid in project_ids_by_init[item.id]:
            tot, comp = issue_stats_by_project.get(pid, (0, 0))
            total_issues += tot
            completed_issues += comp

        serialized.append(
            {
                "id": str(item.id),
                "workspace_id": str(item.workspace_id),
                "name": item.name,
                "description": item.description,
                "state": item.state,
                "start_date": item.start_date.isoformat() if item.start_date else None,
                "end_date": item.end_date.isoformat() if item.end_date else None,
                "lead_id": str(item.lead_id) if item.lead_id else None,
                "lead_detail": _serialize_user(item.lead),
                "logo_props": item.logo_props,
                "project_ids": [p["id"] for p in projects_by_init[item.id]],
                "projects": projects_by_init[item.id],
                "epic_ids": [e["id"] for e in epics_by_init[item.id]],
                "epics": epics_by_init[item.id],
                "total_issues": total_issues,
                "completed_issues": completed_issues,
                "completion_percentage": compute_completion_percentage(total_issues, completed_issues, 0),
                "created_by": str(item.created_by_id) if item.created_by_id else None,
                "created_at": item.created_at.isoformat() if item.created_at else None,
                "updated_at": item.updated_at.isoformat() if item.updated_at else None,
            }
        )
    return serialized


def _can_manage_initiative(user, slug: str, initiative: Initiative) -> bool:
    if initiative.lead_id == user.id or initiative.created_by_id == user.id:
        return True
    return WorkspaceMember.objects.filter(
        workspace__slug=slug,
        member=user,
        role=ROLE.ADMIN.value,
        is_active=True,
    ).exists()


class WorkspaceInitiativeListCreateEndpoint(BaseAPIView):
    """List and create workspace-level Initiatives."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        state_filter = (request.GET.get("state") or "").strip().upper()
        search = (request.GET.get("search") or "").strip()

        queryset = Initiative.objects.filter(workspace__slug=slug).select_related("lead")
        if state_filter and state_filter in InitiativeState.values:
            queryset = queryset.filter(state=state_filter)
        if search:
            queryset = queryset.filter(Q(name__icontains=search) | Q(description__icontains=search))

        initiatives = list(queryset.order_by("-created_at"))
        results = _serialize_initiatives(initiatives, request.user, slug)
        return Response({"count": len(results), "results": results}, status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def post(self, request, slug):
        workspace = Workspace.objects.filter(slug=slug).first()
        if workspace is None:
            return Response({"error": "Workspace not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = InitiativeWriteSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        validated = serializer.validated_data

        lead_id = validated.get("lead_id") or request.user.id
        if not WorkspaceMember.objects.filter(workspace_id=workspace.id, member_id=lead_id, is_active=True).exists():
            return Response({"lead_id": "Lead must be an active member of this workspace."}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            initiative = Initiative.objects.create(
                workspace=workspace,
                name=validated["name"],
                description=validated.get("description", ""),
                state=validated.get("state", InitiativeState.PLANNED),
                start_date=validated.get("start_date"),
                end_date=validated.get("end_date"),
                lead_id=lead_id,
                logo_props=validated.get("logo_props", {}),
            )
            _sync_initiative_links(
                initiative,
                workspace,
                project_ids=validated.get("project_ids"),
                epic_ids=validated.get("epic_ids"),
            )

        initiative = Initiative.objects.select_related("lead").get(pk=initiative.pk)
        return Response(_serialize_initiatives([initiative], request.user, slug)[0], status=status.HTTP_201_CREATED)


class WorkspaceInitiativeDetailEndpoint(BaseAPIView):
    """Retrieve, update, or soft-delete a workspace Initiative."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug, pk):
        initiative = Initiative.objects.filter(pk=pk, workspace__slug=slug).select_related("lead").first()
        if initiative is None:
            return Response({"error": "Initiative not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(_serialize_initiatives([initiative], request.user, slug)[0], status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def patch(self, request, slug, pk):
        initiative = (
            Initiative.objects.filter(pk=pk, workspace__slug=slug)
            .select_related("workspace", "lead")
            .first()
        )
        if initiative is None:
            return Response({"error": "Initiative not found."}, status=status.HTTP_404_NOT_FOUND)

        if not _can_manage_initiative(request.user, slug, initiative):
            return Response(
                {"error": "Only the initiative lead, creator, or workspace admin can edit this initiative."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = InitiativeWriteSerializer(data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        validated = serializer.validated_data

        if "lead_id" in validated and validated["lead_id"] is not None:
            if not WorkspaceMember.objects.filter(
                workspace_id=initiative.workspace_id,
                member_id=validated["lead_id"],
                is_active=True,
            ).exists():
                return Response(
                    {"lead_id": "Lead must be an active member of this workspace."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        with transaction.atomic():
            for field in ("name", "description", "state", "start_date", "end_date", "lead_id", "logo_props"):
                if field in validated:
                    setattr(initiative, field, validated[field])
            initiative.save()
            _sync_initiative_links(
                initiative,
                initiative.workspace,
                project_ids=validated.get("project_ids"),
                epic_ids=validated.get("epic_ids"),
            )

        initiative = Initiative.objects.select_related("lead").get(pk=initiative.pk)
        return Response(_serialize_initiatives([initiative], request.user, slug)[0], status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def delete(self, request, slug, pk):
        initiative = Initiative.objects.filter(pk=pk, workspace__slug=slug).first()
        if initiative is None:
            return Response({"error": "Initiative not found."}, status=status.HTTP_404_NOT_FOUND)

        if not _can_manage_initiative(request.user, slug, initiative):
            return Response(
                {"error": "Only the initiative lead, creator, or workspace admin can delete this initiative."},
                status=status.HTTP_403_FORBIDDEN,
            )

        now = timezone.now()
        with transaction.atomic():
            InitiativeProject.objects.filter(initiative_id=initiative.id).update(deleted_at=now)
            InitiativeEpic.objects.filter(initiative_id=initiative.id).update(deleted_at=now)
            initiative.deleted_at = now
            initiative.save(update_fields=["deleted_at", "updated_at", "updated_by"])
        return Response(status=status.HTTP_204_NO_CONTENT)
