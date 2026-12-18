# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from rest_framework import serializers

from plane_pro.models.initiative import InitiativeState


class InitiativeWriteSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=255)
    description = serializers.CharField(max_length=4000, required=False, allow_blank=True, default="")
    state = serializers.ChoiceField(choices=InitiativeState.choices, required=False, default=InitiativeState.PLANNED)
    start_date = serializers.DateField(required=False, allow_null=True)
    end_date = serializers.DateField(required=False, allow_null=True)
    lead_id = serializers.UUIDField(required=False, allow_null=True)
    logo_props = serializers.DictField(required=False, default=dict)
    project_ids = serializers.ListField(child=serializers.UUIDField(), required=False)
    epic_ids = serializers.ListField(child=serializers.UUIDField(), required=False)

    def validate_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Initiative name cannot be empty.")
        return cleaned

    def validate(self, data):
        start_date = data.get("start_date")
        end_date = data.get("end_date")
        if start_date and end_date and start_date > end_date:
            raise serializers.ValidationError({"end_date": "End date cannot be earlier than start date."})
        return data
