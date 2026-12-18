# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from __future__ import annotations

import re
from datetime import date
from typing import Any
from urllib.parse import urlparse

from django.utils.text import slugify
from rest_framework import serializers

from plane.app.serializers.base import BaseSerializer
from plane_pro.models.custom_property import (
    IssuePropertyDefinition,
    IssuePropertyType,
    IssuePropertyValue,
)

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def normalize_property_options(raw_options: Any) -> list[dict[str, str]]:
    """Normalize select/multi-select options into `{id, label, color}` dicts."""
    if not isinstance(raw_options, list):
        return []
    normalized: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    for idx, entry in enumerate(raw_options):
        if isinstance(entry, str):
            label = entry.strip()
            opt_id = slugify(label) or f"opt-{idx + 1}"
            color = "#64748b"
        elif isinstance(entry, dict):
            label = str(entry.get("label", "")).strip()
            opt_id = str(entry.get("id") or slugify(label) or f"opt-{idx + 1}").strip()
            color = str(entry.get("color") or "#64748b").strip()
        else:
            continue
        if not label or opt_id in seen_ids:
            continue
        seen_ids.add(opt_id)
        normalized.append({"id": opt_id, "label": label, "color": color})
    return normalized


def validate_property_value(definition: IssuePropertyDefinition, raw_value: Any) -> Any:
    """Validate and coerce a single custom property value according to its schema."""
    if raw_value is None or raw_value == "" or raw_value == []:
        if definition.is_required:
            raise serializers.ValidationError(f"'{definition.name}' is required.")
        return None

    prop_type = definition.property_type

    if prop_type == IssuePropertyType.TEXT:
        if not isinstance(raw_value, str):
            raise serializers.ValidationError("Expected a text string.")
        cleaned = raw_value.strip()
        if len(cleaned) > 2000:
            raise serializers.ValidationError("Text value must be 2000 characters or fewer.")
        return cleaned or None

    if prop_type == IssuePropertyType.NUMBER:
        if isinstance(raw_value, bool):
            raise serializers.ValidationError("Expected a numeric value.")
        try:
            num = float(raw_value)
        except (TypeError, ValueError) as exc:
            raise serializers.ValidationError("Expected a numeric value.") from exc
        if num.is_integer():
            return int(num)
        return num

    if prop_type == IssuePropertyType.BOOLEAN:
        if isinstance(raw_value, bool):
            return raw_value
        if isinstance(raw_value, str) and raw_value.lower() in {"true", "false"}:
            return raw_value.lower() == "true"
        raise serializers.ValidationError("Expected a boolean value.")

    if prop_type == IssuePropertyType.DATE:
        if not isinstance(raw_value, str) or not _DATE_RE.match(raw_value.strip()):
            raise serializers.ValidationError("Expected an ISO date string (YYYY-MM-DD).")
        text = raw_value.strip()
        try:
            date.fromisoformat(text)
        except ValueError as exc:
            raise serializers.ValidationError("Invalid calendar date.") from exc
        return text

    if prop_type == IssuePropertyType.URL:
        if not isinstance(raw_value, str):
            raise serializers.ValidationError("Expected a URL string.")
        url = raw_value.strip()
        parsed = urlparse(url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise serializers.ValidationError("URL must start with http:// or https:// and include a valid host.")
        if len(url) > 2000:
            raise serializers.ValidationError("URL is too long.")
        return url

    valid_ids = {opt["id"] for opt in normalize_property_options(definition.options)}

    if prop_type == IssuePropertyType.SELECT:
        if not isinstance(raw_value, str) or raw_value not in valid_ids:
            raise serializers.ValidationError("Selected option is not valid for this property.")
        return raw_value

    if prop_type == IssuePropertyType.MULTI_SELECT:
        if not isinstance(raw_value, list) or not all(isinstance(v, str) for v in raw_value):
            raise serializers.ValidationError("Expected a list of option IDs.")
        invalid = [v for v in raw_value if v not in valid_ids]
        if invalid:
            raise serializers.ValidationError("One or more selected options are invalid.")
        # Deduplicate preserving order
        deduped: list[str] = []
        for item in raw_value:
            if item not in deduped:
                deduped.append(item)
        return deduped

    raise serializers.ValidationError("Unsupported property type.")


class IssuePropertyDefinitionSerializer(BaseSerializer):
    class Meta:
        model = IssuePropertyDefinition
        fields = [
            "id",
            "project",
            "workspace",
            "name",
            "key",
            "description",
            "property_type",
            "options",
            "is_required",
            "is_active",
            "sort_order",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class IssuePropertyDefinitionWriteSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120)
    key = serializers.SlugField(max_length=120, required=False, allow_blank=True)
    description = serializers.CharField(max_length=1000, required=False, allow_blank=True, default="")
    property_type = serializers.ChoiceField(choices=IssuePropertyType.choices, default=IssuePropertyType.TEXT)
    options = serializers.ListField(required=False, default=list)
    is_required = serializers.BooleanField(required=False, default=False)
    is_active = serializers.BooleanField(required=False, default=True)
    sort_order = serializers.FloatField(required=False)

    def validate_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Property name cannot be empty.")
        return cleaned

    def validate(self, data):
        prop_type = data.get("property_type")
        if "options" in data:
            data["options"] = normalize_property_options(data["options"])
        if prop_type in {IssuePropertyType.SELECT, IssuePropertyType.MULTI_SELECT}:
            opts = data.get("options")
            if opts is not None and len(opts) == 0:
                raise serializers.ValidationError({"options": "Select properties require at least one option."})
        return data


class IssuePropertyValueSerializer(BaseSerializer):
    class Meta:
        model = IssuePropertyValue
        fields = [
            "id",
            "issue",
            "project",
            "workspace",
            "property_definition",
            "value",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields
