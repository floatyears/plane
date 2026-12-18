/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import { APIService } from "@/services/api.service";
import type { TProCapabilities } from "../types";

export class ProCapabilitiesService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  async getCapabilities(): Promise<TProCapabilities> {
    return this.get("/api/pro/capabilities/")
      .then((response) => response.data)
      .catch((error) => {
        throw error?.response?.data ?? error;
      });
  }
}
