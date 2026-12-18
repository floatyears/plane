# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from __future__ import annotations

import uuid

from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify
from rest_framework import serializers, status
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission, issue_hidden_from_guest
from plane.app.views.base import BaseAPIView
from plane.db.models import Issue, Project

from plane_pro.models.custom_property import (
    IssuePropertyDefinition,
    IssuePropertyType,
    IssuePropertyValue,
)
from plane_pro.serializers.custom_property import (
    IssuePropertyDefinitionSerializer,
    IssuePropertyDefinitionWriteSerializer,
    validate_property_value,
)


def _generate_unique_property_key(project_id, name: str, requested_key: str = "") -> str:
    base = slugify(requested_key or name)[:100] or f"prop-{uuid.uuid4().hex[:8]}"
    candidate = base
    suffix = 2
    while IssuePropertyDefinition.objects.filter(project_id=project_id, key=candidate).exists():
        candidate = f"{base[:95]}-{suffix}"
        suffix += 1
    return candidate


class ProjectCustomPropertyListCreateEndpoint(BaseAPIView):
    """List and create custom property definitions for a project."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id):
        project = Project.objects.filter(pk=project_id, workspace__slug=slug).first()
        if project is None:
            return Response({"error": "Project not found."}, status=status.HTTP_404_NOT_FOUND)

        include_inactive = request.GET.get("include_inactive") in {"1", "true", "True"}
        queryset = IssuePropertyDefinition.objects.filter(
            workspace__slug=slug,
            project_id=project_id,
        )
        if not include_inactive:
            queryset = queryset.filter(is_active=True)

        serializer = IssuePropertyDefinitionSerializer(queryset.order_by("sort_order", "created_at"), many=True)
        return Response({"results": serializer.data}, status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN])
    def post(self, request, slug, project_id):
        project = (
            Project.objects.filter(pk=project_id, workspace__slug=slug, archived_at__isnull=True)
            .select_related("workspace")
            .first()
        )
        if project is None:
            return Response({"error": "Project not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = IssuePropertyDefinitionWriteSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        validated = serializer.validated_data
        prop_key = _generate_unique_property_key(project.id, validated["name"], validated.get("key", ""))

        definition = IssuePropertyDefinition.objects.create(
            project=project,
            workspace=project.workspace,
            name=validated["name"],
            key=prop_key,
            description=validated.get("description", ""),
            property_type=validated.get("property_type", IssuePropertyType.TEXT),
            options=validated.get("options", []),
            is_required=validated.get("is_required", False),
            is_active=validated.get("is_active", True),
            sort_order=validated.get("sort_order", 65535),
        )
        return Response(IssuePropertyDefinitionSerializer(definition).data, status=status.HTTP_201_CREATED)


class ProjectCustomPropertyDetailEndpoint(BaseAPIView):
    """Update or soft-delete a project custom property definition."""

    @allow_permission([ROLE.ADMIN])
    def patch(self, request, slug, project_id, pk):
        definition = IssuePropertyDefinition.objects.filter(
            pk=pk,
            workspace__slug=slug,
            project_id=project_id,
            project__archived_at__isnull=True,
        ).first()
        if definition is None:
            return Response({"error": "Custom property not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = IssuePropertyDefinitionWriteSerializer(data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        validated = serializer.validated_data
        for field in ("name", "description", "property_type", "options", "is_required", "is_active", "sort_order"):
            if field in validated:
                setattr(definition, field, validated[field])

        definition.save()
        return Response(IssuePropertyDefinitionSerializer(definition).data, status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN])
    def delete(self, request, slug, project_id, pk):
        definition = IssuePropertyDefinition.objects.filter(
            pk=pk,
            workspace__slug=slug,
            project_id=project_id,
            project__archived_at__isnull=True,
        ).first()
        if definition is None:
            return Response({"error": "Custom property not found."}, status=status.HTTP_404_NOT_FOUND)

        now = timezone.now()
        with transaction.atomic():
            IssuePropertyValue.objects.filter(property_definition_id=definition.id).update(deleted_at=now)
            definition.deleted_at = now
            definition.save(update_fields=["deleted_at", "updated_at", "updated_by"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class IssueCustomPropertyValuesEndpoint(BaseAPIView):
    """Read and upsert custom property values for a single work item."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id, issue_id):
        issue = Issue.objects.filter(pk=issue_id, project_id=project_id, workspace__slug=slug).first()
        if issue is None:
            return Response({"error": "Work item not found."}, status=status.HTTP_404_NOT_FOUND)

        if issue_hidden_from_guest(request, slug, project_id, issue_id):
            return Response(
                {"error": "You don't have the required permissions."},
                status=status.HTTP_403_FORBIDDEN,
            )

        definitions = list(
            IssuePropertyDefinition.objects.filter(
                workspace__slug=slug,
                project_id=project_id,
                is_active=True,
            ).order_by("sort_order", "created_at")
        )
        values_qs = IssuePropertyValue.objects.filter(
            workspace__slug=slug,
            project_id=project_id,
            issue_id=issue_id,
            property_definition_id__in=[d.id for d in definitions],
        )
        values_map = {str(item.property_definition_id): item.value for item in values_qs}

        return Response(
            {
                "issue_id": str(issue.id),
                "definitions": IssuePropertyDefinitionSerializer(definitions, many=True).data,
                "values": values_map,
            },
            status=status.HTTP_200_OK,
        )

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def patch(self, request, slug, project_id, issue_id):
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
            return Response({"error": "Work item not found."}, status=status.HTTP_404_NOT_FOUND)

        raw_updates = request.data.get("values")
        if raw_updates is None and "property_definition_id" in request.data:
            raw_updates = {str(request.data["property_definition_id"]): request.data.get("value")}

        if not isinstance(raw_updates, dict) or len(raw_updates) == 0:
            return Response(
                {"error": "Provide a non-empty 'values' mapping or 'property_definition_id'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        definitions_by_id = {
            str(d.id): d
            for d in IssuePropertyDefinition.objects.filter(
                workspace__slug=slug,
                project_id=project_id,
                is_active=True,
                pk__in=list(raw_updates.keys()),
            )
        }

        unknown_ids = [pid for pid in raw_updates.keys() if pid not in definitions_by_id]
        if unknown_ids:
            return Response(
                {"error": f"Unknown or inactive custom properties: {', '.join(unknown_ids)}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        validated_updates: dict[str, object] = {}
        errors: dict[str, str] = {}
        for prop_id, raw_val in raw_updates.items():
            definition = definitions_by_id[prop_id]
            try:
                validated_updates[prop_id] = validate_property_value(definition, raw_val)
            except serializers.ValidationError as exc:
                detail = exc.detail[0] if isinstance(exc.detail, list) and exc.detail else str(exc.detail)
                errors[prop_id] = str(detail)

        if errors:
            return Response({"errors": errors}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            for prop_id, coerced in validated_updates.items():
                definition = definitions_by_id[prop_id]
                existing = IssuePropertyValue.objects.filter(
                    issue_id=issue.id,
                    property_definition_id=definition.id,
                ).first()
                if existing:
                    existing.value = coerced
                    existing.save()
                else:
                    IssuePropertyValue.objects.create(
                        issue=issue,
                        project=issue.project,
                        workspace=issue.workspace,
                        property_definition=definition,
                        value=coerced,
                    )

        all_values = {
            str(item.property_definition_id): item.value
            for item in IssuePropertyValue.objects.filter(
                workspace__slug=slug,
                project_id=project_id,
                issue_id=issue.id,
            )
        }
        return Response({"issue_id": str(issue.id), "values": all_values}, status=status.HTTP_200_OK)
