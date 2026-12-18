# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from rest_framework import serializers

from plane.app.serializers.base import BaseSerializer
from plane.app.serializers.user import UserLiteSerializer

from plane_pro.models.worklog import IssueWorklog, MAX_WORKLOG_DURATION_MINUTES


class IssueWorklogSerializer(BaseSerializer):
    """Read serializer for worklog entries."""

    logged_by_detail = UserLiteSerializer(source="logged_by", read_only=True)

    class Meta:
        model = IssueWorklog
        fields = [
            "id",
            "issue",
            "project",
            "workspace",
            "logged_by",
            "logged_by_detail",
            "description",
            "duration",
            "logged_at",
            "created_by",
            "updated_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class IssueWorklogWriteSerializer(BaseSerializer):
    """Write serializer restricting client-editable worklog fields."""

    duration = serializers.IntegerField(min_value=1, max_value=MAX_WORKLOG_DURATION_MINUTES)
    description = serializers.CharField(max_length=2000, required=False, allow_blank=True, default="")
    logged_at = serializers.DateTimeField(required=False)

    class Meta:
        model = IssueWorklog
        fields = ["duration", "description", "logged_at"]

    def validate_description(self, value: str) -> str:
        return value.strip()
