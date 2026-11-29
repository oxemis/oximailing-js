/**
 * Dates of the API.
 *
 * - Instants are sent by the API either in RFC 3339 (with an offset) or as "YYYY-MM-DD HH:MM:SS"
 *   without offset, which is the wall-clock time of Paris (time zone of the API).
 * - Calendar days ("YYYY-MM-DD", last day of validity...) are kept as strings: a day has no time zone.
 * - Dates sent to the API are formatted in RFC 3339 with the offset of Paris, as the PHP library does:
 *   some services behind the API compare the wall-clock time of the value they receive.
 *
 * Only `Intl` is used (no dependency, no `node:*` module).
 *
 * @internal
 * @module
 */

import { OxiMailingError } from "../errors.ts";

/** Time zone used by the API for dates without offset. */
export const API_TIME_ZONE = "Europe/Paris";

let parisFormatter: Intl.DateTimeFormat | undefined;

function formatter(): Intl.DateTimeFormat {
  parisFormatter ??= new Intl.DateTimeFormat("en-US", {
    timeZone: API_TIME_ZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return parisFormatter;
}

/** Offset of Paris from UTC at this instant, in minutes (60 in winter, 120 in summer). */
export function parisOffsetMinutes(time: number): number {
  const values: Record<string, number> = {};
  for (const part of formatter().formatToParts(new Date(time))) {
    if (part.type !== "literal") values[part.type] = Number(part.value);
  }
  const hour = values["hour"] === 24 ? 0 : (values["hour"] ?? 0);
  const wall = Date.UTC(
    values["year"] ?? 1970,
    (values["month"] ?? 1) - 1,
    values["day"] ?? 1,
    hour,
    values["minute"] ?? 0,
    values["second"] ?? 0,
  );
  const seconds = time - (((time % 1000) + 1000) % 1000);
  return Math.round((wall - seconds) / 60000);
}

/** Instant of a wall-clock time of Paris. */
export function parisWallTime(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  millisecond = 0,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  let time = guess - parisOffsetMinutes(guess) * 60000;
  time = guess - parisOffsetMinutes(time) * 60000;
  return new Date(time);
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}

/** Formats a date in RFC 3339 with the offset of Paris, e.g. "2026-12-01T10:00:00+01:00". */
export function formatDate(date: Date): string {
  const time = date.getTime();
  if (Number.isNaN(time)) {
    throw OxiMailingError.library("Invalid date.");
  }
  const offset = parisOffsetMinutes(time);
  const wall = new Date(time + offset * 60000);
  const sign = offset < 0 ? "-" : "+";
  const abs = Math.abs(offset);
  return (
    `${pad(wall.getUTCFullYear(), 4)}-${pad(wall.getUTCMonth() + 1)}-${pad(wall.getUTCDate())}` +
    `T${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}:${pad(wall.getUTCSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

/** Formats an optional date (undefined / null stay absent). */
export function formatOptionalDate(date: Date | null | undefined): string | undefined {
  return date === null || date === undefined ? undefined : formatDate(date);
}

const INSTANT =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;

/**
 * Reads an instant: RFC 3339, or "YYYY-MM-DD[ HH:MM[:SS]]" in the time zone of the API.
 * Returns null when the value is absent, empty, "0000-00-00..." or unreadable.
 */
export function parseInstant(value: string | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  const text = value.trim();
  if (text === "" || text.startsWith("0000-00-00")) return null;

  const match = INSTANT.exec(text);
  if (match === null) {
    const time = Date.parse(text);
    return Number.isNaN(time) ? null : new Date(time);
  }
  const [, y, mo, d, h = "00", mi = "00", s = "00", fraction = "", offset] = match;
  const month = Number(mo);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31 || Number(h) > 23 || Number(mi) > 59 || Number(s) > 59) {
    return null;
  }
  if (offset !== undefined) {
    const normalized = offset.toUpperCase() === "Z" ? "Z" : `${offset.slice(0, 3)}:${offset.slice(-2)}`;
    const time = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${s}${fraction}${normalized}`);
    return Number.isNaN(time) ? null : new Date(time);
  }
  const millisecond = fraction === "" ? 0 : Math.round(Number(`0${fraction}`) * 1000);
  return parisWallTime(Number(y), month, day, Number(h), Number(mi), Number(s), millisecond);
}

/**
 * Reads a calendar day ("YYYY-MM-DD", possibly followed by a time that is ignored).
 * Returns the day as "YYYY-MM-DD", or null.
 */
export function parseDay(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const match = /^\s*(\d{4}-\d{2}-\d{2})/.exec(value);
  if (match === null || match[1] === undefined || match[1].startsWith("0000")) return null;
  return match[1];
}
