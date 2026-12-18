/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext } from "react";
import { StoreContext } from "@/lib/store-context";
import type { IActiveCyclesStore } from "../store/active-cycles.store";

export const useActiveCycles = (): IActiveCyclesStore => {
  const context = useContext(StoreContext);
  if (context === undefined) {
    throw new Error("useActiveCycles must be used within StoreProvider");
  }
  return context.activeCycles;
};
