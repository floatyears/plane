# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.db.models import Count, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission, issue_hidden_from_guest, visible_issue_q
from plane.app.views.base import BaseAPIView
from plane.db.models import Issue, Project, ProjectMember, WorkspaceMember

from plane_pro.models.worklog import IssueWorklog
from plane_pro.serializers.worklog import IssueWorklogSerializer, IssueWorklogWriteSerializer


def _is_project_or_workspace_admin(user, slug: str, project_id) -> bool:
    is_project_admin = ProjectMember.objects.filter(
        workspace__slug=slug,
        project_id=project_id,
        member=user,
        role=ROLE.ADMIN.value,
        is_active=True,
    ).exists()
    if is_project_admin:
        return True
    return WorkspaceMember.objects.filter(
        workspace__slug=slug,
        member=user,
        role=ROLE.ADMIN.value,
        is_active=True,
    ).exists()


def _can_modify_worklog(user, slug: str, project_id, worklog: IssueWorklog) -> bool:
    if worklog.logged_by_id == user.id or worklog.created_by_id == user.id:
        return True
    return _is_project_or_workspace_admin(user, slug, project_id)


class IssueWorklogListCreateEndpoint(BaseAPIView):
    """List and create time-tracking worklogs for a work item."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id, issue_id):
        issue = (
            Issue.objects.filter(
                pk=issue_id,
                project_id=project_id,
                workspace__slug=slug,
            )
            .select_related("project")
            .first()
        )
        if issue is None:
            return Response(
                {"error": "Work item not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if issue_hidden_from_guest(request, slug, project_id, issue_id):
            return Response(
                {"error": "You don't have the required permissions."},
                status=status.HTTP_403_FORBIDDEN,
            )

        queryset = (
            IssueWorklog.objects.filter(
                workspace__slug=slug,
                project_id=project_id,
                issue_id=issue_id,
            )
            .select_related("logged_by")
            .order_by("-logged_at", "-created_at")
        )
        aggregates = queryset.aggregate(
            total_duration=Coalesce(Sum("duration"), 0),
            count=Count("id"),
        )
        serializer = IssueWorklogSerializer(queryset, many=True)
        return Response(
            {
                "total_duration": aggregates["total_duration"],
                "count": aggregates["count"],
                "is_time_tracking_enabled": bool(issue.project.is_time_tracking_enabled),
                "results": serializer.data,
            },
            status=status.HTTP_200_OK,
        )

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def post(self, request, slug, project_id, issue_id):
        issue = (
            Issue.objects.filter(
                pk=issue_id,
                project_id=project_id,
                workspace__slug=slug,
                project__archived_at__isnull=True,
            )
            .select_related("project", "workspace")
            .first()
        )
        if issue is None:
            return Response(
                {"error": "Work item not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if not issue.project.is_time_tracking_enabled:
            return Response(
                {"error": "Time tracking is not enabled for this project."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = IssueWorklogWriteSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        worklog = serializer.save(
            issue=issue,
            project=issue.project,
            workspace=issue.workspace,
            logged_by=request.user,
        )
        worklog = IssueWorklog.objects.select_related("logged_by").get(pk=worklog.pk)
        return Response(
            IssueWorklogSerializer(worklog).data,
            status=status.HTTP_201_CREATED,
        )


class IssueWorklogDetailEndpoint(BaseAPIView):
    """Update or soft-delete a single worklog entry."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def patch(self, request, slug, project_id, issue_id, pk):
        worklog = (
            IssueWorklog.objects.filter(
                pk=pk,
                issue_id=issue_id,
                project_id=project_id,
                workspace__slug=slug,
                project__archived_at__isnull=True,
            )
            .select_related("project", "logged_by")
            .first()
        )
        if worklog is None:
            return Response(
                {"error": "Worklog entry not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if not worklog.project.is_time_tracking_enabled:
            return Response(
                {"error": "Time tracking is not enabled for this project."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not _can_modify_worklog(request.user, slug, project_id, worklog):
            return Response(
                {"error": "Only the author or a project admin can edit this worklog."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = IssueWorklogWriteSerializer(worklog, data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        worklog = serializer.save()
        return Response(IssueWorklogSerializer(worklog).data, status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def delete(self, request, slug, project_id, issue_id, pk):
        worklog = (
            IssueWorklog.objects.filter(
                pk=pk,
                issue_id=issue_id,
                project_id=project_id,
                workspace__slug=slug,
                project__archived_at__isnull=True,
            )
            .select_related("project")
            .first()
        )
        if worklog is None:
            return Response(
                {"error": "Worklog entry not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if not worklog.project.is_time_tracking_enabled:
            return Response(
                {"error": "Time tracking is not enabled for this project."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not _can_modify_worklog(request.user, slug, project_id, worklog):
            return Response(
                {"error": "Only the author or a project admin can delete this worklog."},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Leaf record: mark soft-deleted directly without spawning a cascading
        # Celery task that is unnecessary for a table with no child relations.
        worklog.deleted_at = timezone.now()
        worklog.save(update_fields=["deleted_at", "updated_at", "updated_by"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProjectWorklogSummaryEndpoint(BaseAPIView):
    """Aggregate logged time across visible work items in a project."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id):
        project = Project.objects.filter(pk=project_id, workspace__slug=slug).first()
        if project is None:
            return Response(
                {"error": "Project not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        visible_issue_ids = Issue.objects.filter(
            visible_issue_q(request.user),
            workspace__slug=slug,
            project_id=project_id,
        ).values("id")

        queryset = IssueWorklog.objects.filter(
            workspace__slug=slug,
            project_id=project_id,
            issue_id__in=visible_issue_ids,
        )
        totals = queryset.aggregate(
            total_duration=Coalesce(Sum("duration"), 0),
            worklog_count=Count("id"),
        )
        by_issue = list(
            queryset.values("issue_id")
            .annotate(total_duration=Coalesce(Sum("duration"), 0), worklog_count=Count("id"))
            .order_by("-total_duration")[:50]
        )
        by_member = list(
            queryset.values("logged_by_id")
            .annotate(total_duration=Coalesce(Sum("duration"), 0), worklog_count=Count("id"))
            .order_by("-total_duration")[:50]
        )
        return Response(
            {
                "project_id": str(project.id),
                "is_time_tracking_enabled": bool(project.is_time_tracking_enabled),
                "total_duration": totals["total_duration"],
                "worklog_count": totals["worklog_count"],
                "by_issue": [
                    {
                        "issue_id": str(row["issue_id"]),
                        "total_duration": row["total_duration"],
                        "worklog_count": row["worklog_count"],
                    }
                    for row in by_issue
                ],
                "by_member": [
                    {
                        "logged_by_id": str(row["logged_by_id"]) if row["logged_by_id"] else None,
                        "total_duration": row["total_duration"],
                        "worklog_count": row["worklog_count"],
                    }
                    for row in by_member
                ],
            },
            status=status.HTTP_200_OK,
        )
