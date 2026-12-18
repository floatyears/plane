# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from __future__ import annotations

from typing import Any

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import Project, ProjectMember, Workspace, WorkspaceMember

from plane_pro.models.teamspace import Teamspace, TeamspaceMember, TeamspaceProject
from plane_pro.serializers.teamspace import TeamspaceWriteSerializer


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


def _is_workspace_admin(user, slug: str) -> bool:
    return WorkspaceMember.objects.filter(
        workspace__slug=slug,
        member=user,
        role=ROLE.ADMIN.value,
        is_active=True,
    ).exists()


def _can_manage_teamspace(user, slug: str, teamspace: Teamspace) -> bool:
    if teamspace.lead_id == user.id or teamspace.created_by_id == user.id:
        return True
    if _is_workspace_admin(user, slug):
        return True
    return TeamspaceMember.objects.filter(
        teamspace_id=teamspace.id,
        member=user,
        role=ROLE.ADMIN.value,
    ).exists()


def _sync_teamspace_links(
    teamspace: Teamspace,
    workspace: Workspace,
    member_ids=None,
    project_ids=None,
    ensure_admin_member_id=None,
) -> None:
    now = timezone.now()

    if member_ids is not None or ensure_admin_member_id is not None:
        requested = set(member_ids or [])
        if ensure_admin_member_id is not None:
            requested.add(ensure_admin_member_id)

        valid_member_ids = set(
            WorkspaceMember.objects.filter(
                workspace_id=workspace.id,
                member_id__in=requested,
                is_active=True,
            ).values_list("member_id", flat=True)
        )
        existing_links = list(TeamspaceMember.objects.filter(teamspace_id=teamspace.id))
        existing_ids = {link.member_id for link in existing_links}

        if member_ids is not None:
            for link in existing_links:
                if link.member_id not in valid_member_ids and link.member_id != ensure_admin_member_id:
                    link.deleted_at = now
                    link.save(update_fields=["deleted_at", "updated_at", "updated_by"])

        for uid in valid_member_ids - existing_ids:
            TeamspaceMember.objects.create(
                workspace=workspace,
                teamspace=teamspace,
                member_id=uid,
                role=ROLE.ADMIN.value if uid == ensure_admin_member_id else ROLE.MEMBER.value,
            )

    if project_ids is not None:
        valid_project_ids = set(
            Project.objects.filter(
                workspace_id=workspace.id,
                pk__in=project_ids,
                archived_at__isnull=True,
            ).values_list("id", flat=True)
        )
        existing_proj_links = list(TeamspaceProject.objects.filter(teamspace_id=teamspace.id))
        existing_proj_ids = {link.project_id for link in existing_proj_links}

        for link in existing_proj_links:
            if link.project_id not in valid_project_ids:
                link.deleted_at = now
                link.save(update_fields=["deleted_at", "updated_at", "updated_by"])

        for pid in valid_project_ids - existing_proj_ids:
            TeamspaceProject.objects.create(workspace=workspace, teamspace=teamspace, project_id=pid)


def _serialize_teamspaces(teamspaces: list[Teamspace], user, slug: str) -> list[dict[str, Any]]:
    ts_ids = [t.id for t in teamspaces]
    if not ts_ids:
        return []

    accessible_project_ids = set(
        ProjectMember.objects.filter(
            workspace__slug=slug,
            member=user,
            is_active=True,
            project__archived_at__isnull=True,
        ).values_list("project_id", flat=True)
    )

    member_links = list(
        TeamspaceMember.objects.filter(teamspace_id__in=ts_ids).select_related("member")
    )
    project_links = list(
        TeamspaceProject.objects.filter(
            teamspace_id__in=ts_ids,
            project_id__in=accessible_project_ids,
        ).select_related("project")
    )

    members_by_ts: dict[Any, list[dict[str, Any]]] = {tid: [] for tid in ts_ids}
    for link in member_links:
        user_data = _serialize_user(link.member)
        if user_data:
            members_by_ts[link.teamspace_id].append({**user_data, "role": link.role})

    projects_by_ts: dict[Any, list[dict[str, Any]]] = {tid: [] for tid in ts_ids}
    for link in project_links:
        projects_by_ts[link.teamspace_id].append(
            {
                "id": str(link.project.id),
                "name": link.project.name,
                "identifier": link.project.identifier,
                "logo_props": link.project.logo_props,
            }
        )

    results: list[dict[str, Any]] = []
    for ts in teamspaces:
        members = members_by_ts[ts.id]
        projects = projects_by_ts[ts.id]
        results.append(
            {
                "id": str(ts.id),
                "workspace_id": str(ts.workspace_id),
                "name": ts.name,
                "description": ts.description,
                "is_private": bool(ts.is_private),
                "lead_id": str(ts.lead_id) if ts.lead_id else None,
                "lead_detail": _serialize_user(ts.lead),
                "logo_props": ts.logo_props,
                "member_ids": [m["id"] for m in members],
                "members": members,
                "member_count": len(members),
                "project_ids": [p["id"] for p in projects],
                "projects": projects,
                "project_count": len(projects),
                "created_by": str(ts.created_by_id) if ts.created_by_id else None,
                "created_at": ts.created_at.isoformat() if ts.created_at else None,
                "updated_at": ts.updated_at.isoformat() if ts.updated_at else None,
            }
        )
    return results


class WorkspaceTeamspaceListCreateEndpoint(BaseAPIView):
    """List and create workspace Teamspaces."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        search = (request.GET.get("search") or "").strip()
        queryset = Teamspace.objects.filter(workspace__slug=slug).select_related("lead")

        if not _is_workspace_admin(request.user, slug):
            member_ts_ids = TeamspaceMember.objects.filter(
                workspace__slug=slug,
                member=request.user,
            ).values("teamspace_id")
            queryset = queryset.filter(Q(is_private=False) | Q(pk__in=member_ts_ids))

        if search:
            queryset = queryset.filter(Q(name__icontains=search) | Q(description__icontains=search))

        teamspaces = list(queryset.order_by("name", "-created_at"))
        results = _serialize_teamspaces(teamspaces, request.user, slug)
        return Response({"count": len(results), "results": results}, status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def post(self, request, slug):
        workspace = Workspace.objects.filter(slug=slug).first()
        if workspace is None:
            return Response({"error": "Workspace not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = TeamspaceWriteSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        validated = serializer.validated_data

        lead_id = validated.get("lead_id") or request.user.id
        if not WorkspaceMember.objects.filter(workspace_id=workspace.id, member_id=lead_id, is_active=True).exists():
            return Response({"lead_id": "Lead must be an active member of this workspace."}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            teamspace = Teamspace.objects.create(
                workspace=workspace,
                name=validated["name"],
                description=validated.get("description", ""),
                lead_id=lead_id,
                logo_props=validated.get("logo_props", {}),
                is_private=validated.get("is_private", False),
            )
            _sync_teamspace_links(
                teamspace,
                workspace,
                member_ids=validated.get("member_ids", []),
                project_ids=validated.get("project_ids", []),
                ensure_admin_member_id=request.user.id,
            )

        teamspace = Teamspace.objects.select_related("lead").get(pk=teamspace.pk)
        return Response(_serialize_teamspaces([teamspace], request.user, slug)[0], status=status.HTTP_201_CREATED)


class WorkspaceTeamspaceDetailEndpoint(BaseAPIView):
    """Retrieve, update, or soft-delete a workspace Teamspace."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug, pk):
        teamspace = Teamspace.objects.filter(pk=pk, workspace__slug=slug).select_related("lead").first()
        if teamspace is None:
            return Response({"error": "Teamspace not found."}, status=status.HTTP_404_NOT_FOUND)

        if teamspace.is_private and not _is_workspace_admin(request.user, slug):
            is_member = TeamspaceMember.objects.filter(teamspace_id=teamspace.id, member=request.user).exists()
            if not is_member:
                return Response({"error": "You don't have access to this private teamspace."}, status=status.HTTP_403_FORBIDDEN)

        return Response(_serialize_teamspaces([teamspace], request.user, slug)[0], status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def patch(self, request, slug, pk):
        teamspace = (
            Teamspace.objects.filter(pk=pk, workspace__slug=slug)
            .select_related("workspace", "lead")
            .first()
        )
        if teamspace is None:
            return Response({"error": "Teamspace not found."}, status=status.HTTP_404_NOT_FOUND)

        if not _can_manage_teamspace(request.user, slug, teamspace):
            return Response(
                {"error": "Only a teamspace lead or workspace admin can edit this teamspace."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = TeamspaceWriteSerializer(data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        validated = serializer.validated_data

        if "lead_id" in validated and validated["lead_id"] is not None:
            if not WorkspaceMember.objects.filter(
                workspace_id=teamspace.workspace_id,
                member_id=validated["lead_id"],
                is_active=True,
            ).exists():
                return Response({"lead_id": "Lead must be an active member of this workspace."}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            for field in ("name", "description", "lead_id", "logo_props", "is_private"):
                if field in validated:
                    setattr(teamspace, field, validated[field])
            teamspace.save()
            _sync_teamspace_links(
                teamspace,
                teamspace.workspace,
                member_ids=validated.get("member_ids"),
                project_ids=validated.get("project_ids"),
            )

        teamspace = Teamspace.objects.select_related("lead").get(pk=teamspace.pk)
        return Response(_serialize_teamspaces([teamspace], request.user, slug)[0], status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def delete(self, request, slug, pk):
        teamspace = Teamspace.objects.filter(pk=pk, workspace__slug=slug).first()
        if teamspace is None:
            return Response({"error": "Teamspace not found."}, status=status.HTTP_404_NOT_FOUND)

        if not _can_manage_teamspace(request.user, slug, teamspace):
            return Response(
                {"error": "Only a teamspace lead or workspace admin can delete this teamspace."},
                status=status.HTTP_403_FORBIDDEN,
            )

        now = timezone.now()
        with transaction.atomic():
            TeamspaceMember.objects.filter(teamspace_id=teamspace.id).update(deleted_at=now)
            TeamspaceProject.objects.filter(teamspace_id=teamspace.id).update(deleted_at=now)
            teamspace.deleted_at = now
            teamspace.save(update_fields=["deleted_at", "updated_at", "updated_by"])
        return Response(status=status.HTTP_204_NO_CONTENT)
