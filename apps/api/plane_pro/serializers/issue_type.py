# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from rest_framework import serializers

from plane.app.serializers.base import BaseSerializer
from plane.db.models import Issue
from plane.db.models.issue_type import IssueType, ProjectIssueType


class IssueTypeSerializer(BaseSerializer):
    """Read serializer for workspace/project work item types."""

    class Meta:
        model = IssueType
        fields = [
            "id",
            "workspace",
            "name",
            "description",
            "logo_props",
            "is_epic",
            "is_default",
            "is_active",
            "level",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class ProjectIssueTypeWriteSerializer(serializers.Serializer):
    """Strict write serializer for creating or updating a project work item type."""

    name = serializers.CharField(max_length=255)
    description = serializers.CharField(max_length=1000, required=False, allow_blank=True, default="")
    logo_props = serializers.DictField(required=False, default=dict)
    is_epic = serializers.BooleanField(required=False, default=False)
    is_default = serializers.BooleanField(required=False, default=False)
    is_active = serializers.BooleanField(required=False, default=True)
    level = serializers.IntegerField(min_value=0, max_value=10, required=False, default=0)

    def validate_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Work item type name cannot be empty.")
        return cleaned

    def validate_description(self, value: str) -> str:
        return value.strip()


class ProjectIssueTypeSerializer(BaseSerializer):
    """Project-scoped link wrapping an IssueType with per-project defaults and counts."""

    issue_type_detail = IssueTypeSerializer(source="issue_type", read_only=True)
    issue_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = ProjectIssueType
        fields = [
            "id",
            "project",
            "workspace",
            "issue_type",
            "issue_type_detail",
            "level",
            "is_default",
            "issue_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class EpicCreateSerializer(serializers.Serializer):
    """Write serializer for creating an Epic work item."""

    name = serializers.CharField(max_length=255)
    description_html = serializers.CharField(required=False, allow_blank=True, default="<p></p>")
    priority = serializers.ChoiceField(
        choices=[choice[0] for choice in Issue.PRIORITY_CHOICES],
        required=False,
        default="none",
    )
    start_date = serializers.DateField(required=False, allow_null=True)
    target_date = serializers.DateField(required=False, allow_null=True)
    state_id = serializers.UUIDField(required=False, allow_null=True)
    type_id = serializers.UUIDField(required=False, allow_null=True)

    def validate_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Epic name cannot be empty.")
        return cleaned

    def validate(self, data):
        start_date = data.get("start_date")
        target_date = data.get("target_date")
        if start_date and target_date and start_date > target_date:
            raise serializers.ValidationError({"target_date": "Target date cannot be earlier than start date."})
        return data
