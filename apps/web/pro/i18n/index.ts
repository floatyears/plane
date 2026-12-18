/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback } from "react";
import { useTranslation } from "@plane/i18n";
import { PRO_LOCALES } from "./locales";
import type { TProLocaleKey, TProTranslationKey } from "./locales";

const resolveLocale = (locale: string | undefined): TProLocaleKey => {
  if (!locale) return "en";
  if (locale in PRO_LOCALES) return locale as TProLocaleKey;
  if (locale.toLowerCase().startsWith("zh-tw") || locale.toLowerCase().startsWith("zh-hk")) return "zh-TW";
  if (locale.toLowerCase().startsWith("zh")) return "zh-CN";
  return "en";
};

export const useProTranslation = () => {
  const { currentLocale } = useTranslation();
  const locale = resolveLocale(currentLocale);

  const pt = useCallback(
    (key: TProTranslationKey): string => PRO_LOCALES[locale][key] ?? PRO_LOCALES.en[key] ?? key,
    [locale]
  );

  return { pt, locale };
};
