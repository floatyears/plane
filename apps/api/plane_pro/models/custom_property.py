# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.db import models
from django.db.models import Q

from plane.db.models.project import ProjectBaseModel


class IssuePropertyType(models.TextChoices):
    TEXT = "TEXT", "Text"
    NUMBER = "NUMBER", "Number"
    BOOLEAN = "BOOLEAN", "Boolean"
    DATE = "DATE", "Date"
    SELECT = "SELECT", "Select"
    MULTI_SELECT = "MULTI_SELECT", "Multi Select"
    URL = "URL", "URL"


class IssuePropertyDefinition(ProjectBaseModel):
    """Project-scoped custom property schema for work items."""

    name = models.CharField(max_length=120)
    key = models.SlugField(max_length=120)
    description = models.TextField(blank=True, default="")
    property_type = models.CharField(
        max_length=24,
        choices=IssuePropertyType.choices,
        default=IssuePropertyType.TEXT,
    )
    options = models.JSONField(default=list, blank=True)
    is_required = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    sort_order = models.FloatField(default=65535)

    class Meta:
        verbose_name = "Issue Property Definition"
        verbose_name_plural = "Issue Property Definitions"
        db_table = "pro_issue_property_definitions"
        ordering = ("sort_order", "created_at")
        constraints = [
            models.UniqueConstraint(
                fields=["project", "key"],
                condition=Q(deleted_at__isnull=True),
                name="pro_prop_def_unique_project_key_active",
            )
        ]
        indexes = [
            models.Index(
                fields=["workspace", "project", "deleted_at"],
                name="pro_prop_def_scope_idx",
            )
        ]

    def __str__(self) -> str:
        return f"{self.project_id}:{self.key}"


class IssuePropertyValue(ProjectBaseModel):
    """Typed custom property value assigned to a specific work item."""

    issue = models.ForeignKey(
        "db.Issue",
        on_delete=models.CASCADE,
        related_name="pro_property_values",
    )
    property_definition = models.ForeignKey(
        IssuePropertyDefinition,
        on_delete=models.CASCADE,
        related_name="values",
    )
    value = models.JSONField(null=True, blank=True)

    class Meta:
        verbose_name = "Issue Property Value"
        verbose_name_plural = "Issue Property Values"
        db_table = "pro_issue_property_values"
        ordering = ("created_at",)
        constraints = [
            models.UniqueConstraint(
                fields=["issue", "property_definition"],
                condition=Q(deleted_at__isnull=True),
                name="pro_prop_val_unique_issue_def_active",
            )
        ]
        indexes = [
            models.Index(
                fields=["workspace", "project", "issue", "deleted_at"],
                name="pro_prop_val_issue_idx",
            )
        ]

    def save(self, *args, **kwargs):
        if self.issue_id and not self.project_id:
            self.project = self.issue.project
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.issue_id}:{self.property_definition_id}"
