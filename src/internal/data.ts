/**
 * Tolerant, case-insensitive reader of a JSON object decoded from an answer of the API.
 *
 * Missing keys, null values and unexpected types fall back to the given default: an object built
 * from an answer of the API never fails on a field that is absent, null or of another type.
 *
 * @internal
 * @module
 */

import { parseDay, parseInstant } from "./dates.ts";

/** A JSON object. */
export type JsonObject = Record<string, unknown>;

/** True for a plain JSON object (not null, not an array). */
export function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const text = value.trim();
    return NUMERIC.test(text) ? Number(text) : null;
  }
  if (typeof value === "boolean") return value ? 1 : 0;
  return null;
}

function toStringValue(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : null;
  if (typeof value === "boolean") return value ? "1" : "0";
  return null;
}

/** @internal */
export class Data {
  readonly #values = new Map<string, unknown>();
  readonly #raw: JsonObject;

  constructor(raw: JsonObject = {}) {
    this.#raw = raw;
    for (const [key, value] of Object.entries(raw)) {
      this.#values.set(key.toLowerCase(), value);
    }
  }

  /** Reader of any decoded JSON value (anything but an object gives an empty reader). */
  static of(value: unknown): Data {
    if (Array.isArray(value)) return new Data(Object.fromEntries(value.entries()));
    return new Data(isRecord(value) ? value : {});
  }

  /** Readers of a JSON array of objects (an object is read as the list of its values). */
  static listOf(value: unknown): Data[] {
    if (Array.isArray(value)) return value.map((item) => Data.of(item));
    if (isRecord(value)) return Object.values(value).map((item) => Data.of(item));
    return [];
  }

  /** Original data, with its original keys. */
  toObject(): JsonObject {
    return this.#raw;
  }

  has(key: string): boolean {
    return this.#values.has(key.toLowerCase());
  }

  raw(key: string): unknown {
    return this.#values.get(key.toLowerCase()) ?? null;
  }

  string(key: string, fallback = ""): string {
    return this.nullableString(key) ?? fallback;
  }

  nullableString(key: string): string | null {
    return toStringValue(this.raw(key));
  }

  int(key: string, fallback = 0): number {
    return this.nullableInt(key) ?? fallback;
  }

  nullableInt(key: string): number | null {
    const value = toNumber(this.raw(key));
    return value === null ? null : Math.trunc(value);
  }

  float(key: string, fallback = 0): number {
    const value = this.raw(key);
    return typeof value === "boolean" ? fallback : (toNumber(value) ?? fallback);
  }

  bool(key: string, fallback = false): boolean {
    return this.nullableBool(key) ?? fallback;
  }

  nullableBool(key: string): boolean | null {
    const value = this.raw(key);
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value !== 0;
    if (typeof value === "string") {
      const text = value.trim().toLowerCase();
      if (["1", "true", "yes", "on"].includes(text)) return true;
      if (["0", "false", "no", "off", ""].includes(text)) return false;
    }
    return null;
  }

  /** Nested object. */
  data(key: string): Data {
    return Data.of(this.raw(key));
  }

  /** Nested array of objects. */
  dataList(key: string): Data[] {
    return Data.listOf(this.raw(key));
  }

  /** Nested array of scalars, as strings. */
  stringList(key: string): string[] {
    const value = this.raw(key);
    if (!Array.isArray(value)) return [];
    const result: string[] = [];
    for (const item of value) {
      const text = toStringValue(item);
      if (text !== null) result.push(text);
    }
    return result;
  }

  /** Comma-separated list of integers ("12,13"), one integer, or a JSON array of integers. */
  intList(key: string): number[] {
    let value = this.raw(key);
    if (typeof value === "number") return Number.isFinite(value) ? [Math.trunc(value)] : [];
    if (typeof value === "string") value = value.split(",");
    if (!Array.isArray(value)) return [];
    const result: number[] = [];
    for (const item of value) {
      if (typeof item === "boolean") continue;
      const number = toNumber(item);
      if (number !== null) result.push(Math.trunc(number));
    }
    return result;
  }

  /** Nested object as is (an array is converted to an object), or null. */
  record(key: string): JsonObject | null {
    const value = this.raw(key);
    if (Array.isArray(value)) return Object.fromEntries(value.entries());
    return isRecord(value) ? value : null;
  }

  /** Instant (RFC 3339, or "YYYY-MM-DD HH:MM:SS" in the time zone of the API), or null. */
  instant(key: string): Date | null {
    return parseInstant(this.nullableString(key));
  }

  /** Calendar day "YYYY-MM-DD" (a time after the day is ignored), or null. */
  day(key: string): string | null {
    return parseDay(this.nullableString(key));
  }
}

/** Decodes a value that may be a JSON string holding an object (EventInfos, SendingInfos...). */
export function decodeNested(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}
