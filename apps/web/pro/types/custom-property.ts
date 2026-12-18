/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export type TCustomPropertyType = "TEXT" | "NUMBER" | "BOOLEAN" | "DATE" | "SELECT" | "MULTI_SELECT" | "URL";

export interface TCustomPropertyOption {
  id: string;
  label: string;
  color: string;
}

export interface TIssuePropertyDefinition {
  id: string;
  project: string;
  workspace: string;
  name: string;
  key: string;
  description: string;
  property_type: TCustomPropertyType;
  options: TCustomPropertyOption[];
  is_required: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface TIssuePropertyDefinitionPayload {
  name: string;
  description?: string;
  property_type: TCustomPropertyType;
  options?: TCustomPropertyOption[];
  is_required?: boolean;
  is_active?: boolean;
}

export type TCustomPropertyValue = string | number | boolean | string[] | null;

export interface TIssueCustomPropertiesResponse {
  issue_id: string;
  definitions: TIssuePropertyDefinition[];
  values: Record<string, TCustomPropertyValue>;
}
