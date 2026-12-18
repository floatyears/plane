# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone

from plane.db.models.project import ProjectBaseModel

# Up to 1 year (365 days * 24 hours * 60 minutes) per worklog entry.
MAX_WORKLOG_DURATION_MINUTES = 525600


class IssueWorklog(ProjectBaseModel):
    """Time tracking entry logged against a work item.

    Stored in the isolated ``plane_pro`` app (table ``pro_issue_worklogs``) so
    upstream ``plane.db`` models and migrations never have to be modified.
    """

    issue = models.ForeignKey(
        "db.Issue",
        on_delete=models.CASCADE,
        related_name="pro_worklogs",
    )
    logged_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="pro_logged_worklogs",
        null=True,
        blank=True,
    )
    description = models.TextField(blank=True, default="")
    duration = models.PositiveIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(MAX_WORKLOG_DURATION_MINUTES)],
        help_text="Duration logged in minutes",
    )
    logged_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        verbose_name = "Issue Worklog"
        verbose_name_plural = "Issue Worklogs"
        db_table = "pro_issue_worklogs"
        ordering = ("-logged_at", "-created_at")
        indexes = [
            models.Index(
                fields=["workspace", "project", "issue", "deleted_at"],
                name="pro_worklog_scope_idx",
            ),
            models.Index(
                fields=["project", "logged_by", "deleted_at"],
                name="pro_worklog_member_idx",
            ),
        ]

    def save(self, *args, **kwargs):
        if self.issue_id and not self.project_id:
            self.project = self.issue.project
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.issue_id} ({self.duration}m)"
