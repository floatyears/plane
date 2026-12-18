# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.conf import settings
from django.db import models
from django.db.models import Q

from plane.db.models.base import BaseModel


class InitiativeState(models.TextChoices):
    DRAFT = "DRAFT", "Draft"
    PLANNED = "PLANNED", "Planned"
    ACTIVE = "ACTIVE", "Active"
    COMPLETED = "COMPLETED", "Completed"
    CLOSED = "CLOSED", "Closed"


class Initiative(BaseModel):
    """Workspace-level strategic initiative grouping projects and epics."""

    workspace = models.ForeignKey(
        "db.Workspace",
        on_delete=models.CASCADE,
        related_name="pro_initiatives",
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    state = models.CharField(
        max_length=24,
        choices=InitiativeState.choices,
        default=InitiativeState.PLANNED,
    )
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    lead = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="pro_led_initiatives",
        null=True,
        blank=True,
    )
    logo_props = models.JSONField(default=dict, blank=True)

    class Meta:
        verbose_name = "Initiative"
        verbose_name_plural = "Initiatives"
        db_table = "pro_initiatives"
        ordering = ("-created_at",)
        indexes = [
            models.Index(
                fields=["workspace", "state", "deleted_at"],
                name="pro_initiative_ws_state_idx",
            )
        ]

    def __str__(self) -> str:
        return self.name


class InitiativeProject(BaseModel):
    """Link table connecting a workspace Initiative to a Project."""

    workspace = models.ForeignKey(
        "db.Workspace",
        on_delete=models.CASCADE,
        related_name="pro_initiative_projects",
    )
    initiative = models.ForeignKey(
        Initiative,
        on_delete=models.CASCADE,
        related_name="initiative_projects",
    )
    project = models.ForeignKey(
        "db.Project",
        on_delete=models.CASCADE,
        related_name="pro_initiatives",
    )

    class Meta:
        verbose_name = "Initiative Project"
        verbose_name_plural = "Initiative Projects"
        db_table = "pro_initiative_projects"
        constraints = [
            models.UniqueConstraint(
                fields=["initiative", "project"],
                condition=Q(deleted_at__isnull=True),
                name="pro_init_proj_unique_active",
            )
        ]

    def __str__(self) -> str:
        return f"{self.initiative_id}->{self.project_id}"


class InitiativeEpic(BaseModel):
    """Link table connecting a workspace Initiative to an Epic work item."""

    workspace = models.ForeignKey(
        "db.Workspace",
        on_delete=models.CASCADE,
        related_name="pro_initiative_epics",
    )
    initiative = models.ForeignKey(
        Initiative,
        on_delete=models.CASCADE,
        related_name="initiative_epics",
    )
    epic = models.ForeignKey(
        "db.Issue",
        on_delete=models.CASCADE,
        related_name="pro_initiative_links",
    )

    class Meta:
        verbose_name = "Initiative Epic"
        verbose_name_plural = "Initiative Epics"
        db_table = "pro_initiative_epics"
        constraints = [
            models.UniqueConstraint(
                fields=["initiative", "epic"],
                condition=Q(deleted_at__isnull=True),
                name="pro_init_epic_unique_active",
            )
        ]

    def __str__(self) -> str:
        return f"{self.initiative_id}->{self.epic_id}"
