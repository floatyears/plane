# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Production settings with Plane Pro extensions enabled."""

from .mixin import load_upstream_settings

load_upstream_settings("plane.settings.production", globals())
