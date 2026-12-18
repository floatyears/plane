# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Shared settings overlay for Plane Pro.

Each environment module (``local``, ``production``, ``test``) imports the
corresponding upstream ``plane.settings.*`` module and then calls
``apply_pro_settings(globals())`` so upstream settings stay completely intact.
"""

from __future__ import annotations

import os
from typing import Any


def _env_flag(name: str, default: bool = True) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() not in {"0", "false", "no", "off", ""}


def apply_pro_settings(namespace: dict[str, Any]) -> None:
    """Attach ``plane_pro`` to Django apps, URL routing, and feature flags."""
    installed_apps = list(namespace.get("INSTALLED_APPS", []))
    if "plane_pro" not in installed_apps:
        installed_apps.append("plane_pro")
    namespace["INSTALLED_APPS"] = installed_apps

    namespace["ROOT_URLCONF"] = "plane_pro.urls"

    celery_imports = tuple(namespace.get("CELERY_IMPORTS", ()))
    pro_celery_imports: tuple[str, ...] = ()
    namespace["CELERY_IMPORTS"] = celery_imports + tuple(
        mod for mod in pro_celery_imports if mod not in celery_imports
    )

    namespace["PLANE_PRO_ENABLED"] = _env_flag("PLANE_PRO_ENABLED", True)
    namespace["PLANE_PRO_FEATURES"] = {
        "time_tracking": _env_flag("PLANE_PRO_TIME_TRACKING", True),
        "active_cycles": _env_flag("PLANE_PRO_ACTIVE_CYCLES", True),
        "work_item_types": _env_flag("PLANE_PRO_WORK_ITEM_TYPES", True),
        "custom_properties": _env_flag("PLANE_PRO_CUSTOM_PROPERTIES", True),
        "initiatives": _env_flag("PLANE_PRO_INITIATIVES", True),
        "teamspaces": _env_flag("PLANE_PRO_TEAMSPACES", True),
    }
