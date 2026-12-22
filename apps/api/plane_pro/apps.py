# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.apps import AppConfig
from django.db.models.signals import post_save, pre_save


def _default_profile_language_zh_cn(sender, instance, **kwargs):
    if instance._state.adding and instance.language == "en":
        instance.language = "zh-CN"


def _default_project_enable_issue_types(sender, instance, **kwargs):
    if instance._state.adding:
        instance.is_issue_type_enabled = True


def _seed_project_issue_types_on_create(sender, instance, created, **kwargs):
    if created and instance.is_issue_type_enabled:
        from plane_pro.views.issue_type import ensure_default_project_issue_types

        ensure_default_project_issue_types(instance)


class PlaneProConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "plane_pro"
    label = "plane_pro"
    verbose_name = "Plane Pro Extensions"

    def ready(self):
        from plane.db.models import Profile, Project

        pre_save.connect(
            _default_profile_language_zh_cn,
            sender=Profile,
            dispatch_uid="plane_pro_default_profile_language_zh_cn",
        )
        pre_save.connect(
            _default_project_enable_issue_types,
            sender=Project,
            dispatch_uid="plane_pro_default_project_enable_issue_types",
        )
        post_save.connect(
            _seed_project_issue_types_on_create,
            sender=Project,
            dispatch_uid="plane_pro_seed_project_issue_types_on_create",
        )
