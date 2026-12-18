/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { formatDuration, MAX_WORKLOG_MINUTES, parseDurationToMinutes } from "../utils/duration";

describe("pro time-tracking duration helpers", () => {
  it("parses valid human-readable durations into minutes", () => {
    expect(parseDurationToMinutes("45")).toBe(45);
    expect(parseDurationToMinutes("45m")).toBe(45);
    expect(parseDurationToMinutes("2h")).toBe(120);
    expect(parseDurationToMinutes("1.5h")).toBe(90);
    expect(parseDurationToMinutes("1h 30m")).toBe(90);
    expect(parseDurationToMinutes("1h30m")).toBe(90);
    expect(parseDurationToMinutes("1d 2h 15m")).toBe(8 * 60 + 120 + 15);
    expect(parseDurationToMinutes(String(MAX_WORKLOG_MINUTES))).toBe(MAX_WORKLOG_MINUTES);
  });

  it("rejects empty, zero, negative, malformed, or out-of-range inputs", () => {
    expect(parseDurationToMinutes("")).toBeNull();
    expect(parseDurationToMinutes("   ")).toBeNull();
    expect(parseDurationToMinutes("0")).toBeNull();
    expect(parseDurationToMinutes("0h")).toBeNull();
    expect(parseDurationToMinutes("-30m")).toBeNull();
    expect(parseDurationToMinutes("2h foo")).toBeNull();
    expect(parseDurationToMinutes("abc")).toBeNull();
    expect(parseDurationToMinutes(String(MAX_WORKLOG_MINUTES + 1))).toBeNull();
  });

  it("formats minutes concisely", () => {
    expect(formatDuration(0)).toBe("0m");
    expect(formatDuration(null)).toBe("0m");
    expect(formatDuration(-5)).toBe("0m");
    expect(formatDuration(45)).toBe("45m");
    expect(formatDuration(60)).toBe("1h");
    expect(formatDuration(90)).toBe("1h 30m");
    expect(formatDuration(125)).toBe("2h 5m");
  });
});
