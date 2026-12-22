# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Shared settings overlay for Plane Pro.

Each environment module (``local``, ``production``, ``test``) delegates to
``load_upstream_settings("plane.settings.<env>", globals())`` so upstream
settings remain untouched while avoiding the circular import triggered by
``plane/__init__.py`` eagerly importing ``plane.celery`` -> ``redis_instance()``.
"""

from __future__ import annotations

import importlib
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


def load_upstream_settings(module_name: str, target_globals: dict[str, Any]) -> None:
    """Safely load an upstream ``plane.settings.*`` module and apply Pro overrides.

    ``plane/__init__.py`` imports ``plane.celery`` which immediately calls
    ``redis_instance()`` and accesses ``django.conf.settings.REDIS_SSL``. When
    ``DJANGO_SETTINGS_MODULE`` points to ``plane_pro.settings.*``, Django is
    mid-import of the ``plane_pro`` module when ``plane/__init__.py`` executes,
    causing a re-entrant ``settings._setup()`` to wrap the still-empty module.

    Temporarily pointing ``DJANGO_SETTINGS_MODULE`` to the upstream module while
    importing it breaks that cycle cleanly without editing any upstream file.
    """
    from django.conf import settings as django_settings
    from django.utils.functional import empty

    original_module = os.environ.get("DJANGO_SETTINGS_MODULE")
    was_unconfigured = django_settings._wrapped is empty
    os.environ["DJANGO_SETTINGS_MODULE"] = module_name
    try:
        upstream_mod = importlib.import_module(module_name)
    finally:
        if original_module is not None:
            os.environ["DJANGO_SETTINGS_MODULE"] = original_module
        if was_unconfigured:
            django_settings._wrapped = empty

    for attr in dir(upstream_mod):
        if attr.isupper():
            target_globals[attr] = getattr(upstream_mod, attr)

    apply_pro_settings(target_globals)
