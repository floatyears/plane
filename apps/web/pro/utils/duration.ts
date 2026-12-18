/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export const MAX_WORKLOG_MINUTES = 525600;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_WORKDAY = 8 * MINUTES_PER_HOUR;

/**
 * Parse human-readable duration strings into integer minutes.
 *
 * Supported formats:
 * - Pure positive integer (minutes): "45", "90"
 * - Unit tokens (d = 8h workday, h = 60m, m = 1m): "1h 30m", "2h", "1.5h", "1d 2h", "45m"
 *
 * Returns `null` when the input is empty, invalid, <= 0, or exceeds MAX_WORKLOG_MINUTES.
 */
export function parseDurationToMinutes(raw: string): number | null {
  const input = raw.trim().toLowerCase();
  if (!input) return null;

  // Plain integer -> minutes
  if (/^\d+$/.test(input)) {
    const minutes = Number.parseInt(input, 10);
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > MAX_WORKLOG_MINUTES) return null;
    return minutes;
  }

  // Sequence of "<number><d|h|m>" tokens separated by optional whitespace
  const tokenPattern = /(\d+(?:\.\d+)?)\s*(d|h|m)/g;
  let totalMinutes = 0;
  let consumed = "";

  for (const match of input.matchAll(tokenPattern)) {
    const amount = Number.parseFloat(match[1]);
    const unit = match[2];
    if (!Number.isFinite(amount) || amount <= 0) return null;

    if (unit === "d") totalMinutes += amount * MINUTES_PER_WORKDAY;
    else if (unit === "h") totalMinutes += amount * MINUTES_PER_HOUR;
    else if (unit === "m") totalMinutes += amount;

    consumed += match[0];
  }

  // Reject inputs containing unexpected trailing/leading characters (e.g. "2h foo")
  if (!consumed || consumed.replace(/\s+/g, "") !== input.replace(/\s+/g, "")) {
    return null;
  }

  const rounded = Math.round(totalMinutes);
  if (!Number.isFinite(rounded) || rounded < 1 || rounded > MAX_WORKLOG_MINUTES) return null;
  return rounded;
}

/**
 * Format duration in minutes into a compact human-readable string (e.g. "1h 30m").
 */
export function formatDuration(totalMinutes: number | null | undefined): string {
  if (!totalMinutes || !Number.isFinite(totalMinutes) || totalMinutes <= 0) return "0m";

  const rounded = Math.round(totalMinutes);
  const hours = Math.floor(rounded / MINUTES_PER_HOUR);
  const minutes = rounded % MINUTES_PER_HOUR;

  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  return `${minutes}m`;
}
