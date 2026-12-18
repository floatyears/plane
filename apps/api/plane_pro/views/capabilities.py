# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.conf import settings
from rest_framework import status
from rest_framework.response import Response

from plane.app.views.base import BaseAPIView


class ProCapabilitiesEndpoint(BaseAPIView):
    """Expose active Plane Pro module flags for the authenticated session."""

    def get(self, request):
        return Response(
            {
                "edition": "pro",
                "enabled": bool(getattr(settings, "PLANE_PRO_ENABLED", True)),
                "features": dict(getattr(settings, "PLANE_PRO_FEATURES", {})),
            },
            status=status.HTTP_200_OK,
        )
