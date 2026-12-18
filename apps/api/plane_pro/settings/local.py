# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Local development settings with Plane Pro extensions enabled."""

from plane.settings.local import *  # noqa: F401, F403

from .mixin import apply_pro_settings

apply_pro_settings(globals())
