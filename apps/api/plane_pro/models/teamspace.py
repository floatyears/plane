# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.conf import settings
from django.db import models
from django.db.models import Q

from plane.db.models.base import BaseModel


class Teamspace(BaseModel):
    """Workspace-level teamspace grouping members and projects."""

    workspace = models.ForeignKey(
        "db.Workspace",
        on_delete=models.CASCADE,
        related_name="pro_teamspaces",
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    lead = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="pro_led_teamspaces",
        null=True,
        blank=True,
    )
    logo_props = models.JSONField(default=dict, blank=True)
    is_private = models.BooleanField(default=False)

    class Meta:
        verbose_name = "Teamspace"
        verbose_name_plural = "Teamspaces"
        db_table = "pro_teamspaces"
        ordering = ("name", "-created_at")
        indexes = [
            models.Index(
                fields=["workspace", "deleted_at"],
                name="pro_teamspace_ws_idx",
            )
        ]

    def __str__(self) -> str:
        return self.name


class TeamspaceMember(BaseModel):
    """Membership linking a workspace user to a Teamspace."""

    workspace = models.ForeignKey(
        "db.Workspace",
        on_delete=models.CASCADE,
        related_name="pro_teamspace_members",
    )
    teamspace = models.ForeignKey(
        Teamspace,
        on_delete=models.CASCADE,
        related_name="members",
    )
    member = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="pro_teamspaces",
    )
    role = models.PositiveSmallIntegerField(default=15)

    class Meta:
        verbose_name = "Teamspace Member"
        verbose_name_plural = "Teamspace Members"
        db_table = "pro_teamspace_members"
        constraints = [
            models.UniqueConstraint(
                fields=["teamspace", "member"],
                condition=Q(deleted_at__isnull=True),
                name="pro_teamspace_member_unique_active",
            )
        ]

    def __str__(self) -> str:
        return f"{self.teamspace_id}:{self.member_id}"


class TeamspaceProject(BaseModel):
    """Association linking a Project to a Teamspace."""

    workspace = models.ForeignKey(
        "db.Workspace",
        on_delete=models.CASCADE,
        related_name="pro_teamspace_projects",
    )
    teamspace = models.ForeignKey(
        Teamspace,
        on_delete=models.CASCADE,
        related_name="projects",
    )
    project = models.ForeignKey(
        "db.Project",
        on_delete=models.CASCADE,
        related_name="pro_teamspaces",
    )

    class Meta:
        verbose_name = "Teamspace Project"
        verbose_name_plural = "Teamspace Projects"
        db_table = "pro_teamspace_projects"
        constraints = [
            models.UniqueConstraint(
                fields=["teamspace", "project"],
                condition=Q(deleted_at__isnull=True),
                name="pro_teamspace_project_unique_active",
            )
        ]

    def __str__(self) -> str:
        return f"{self.teamspace_id}->{self.project_id}"
