# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Isolated Plane Pro extension app.

Keep this package outside ``plane.*`` so upstream ``migrations_lockfile.txt``
(which tracks apps whose dotted path starts with ``plane.``) remains untouched
and merges cleanly with upstream releases.
"""
