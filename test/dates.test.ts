import assert from "node:assert/strict";
import { test } from "node:test";
import { formatDate, parseDay, parseInstant, parisWallTime } from "../src/internal/dates.ts";

test("dates are sent in RFC 3339 with the offset of Paris", () => {
  assert.equal(formatDate(new Date("2026-12-01T09:00:00Z")), "2026-12-01T10:00:00+01:00");
  assert.equal(formatDate(new Date("2026-07-01T08:30:15.999Z")), "2026-07-01T10:30:15+02:00");
  // Around the changes of time
  assert.equal(formatDate(new Date("2026-03-29T00:59:59Z")), "2026-03-29T01:59:59+01:00");
  assert.equal(formatDate(new Date("2026-03-29T01:00:00Z")), "2026-03-29T03:00:00+02:00");
  assert.equal(formatDate(new Date("2026-10-25T00:59:59Z")), "2026-10-25T02:59:59+02:00");
  assert.equal(formatDate(new Date("2026-10-25T01:00:00Z")), "2026-10-25T02:00:00+01:00");
  assert.throws(() => formatDate(new Date("invalid")));
});

test("instants without offset are Paris time", () => {
  assert.equal(parseInstant("2026-11-02 10:00:00")?.toISOString(), "2026-11-02T09:00:00.000Z");
  assert.equal(parseInstant("2026-07-02T10:00:00")?.toISOString(), "2026-07-02T08:00:00.000Z");
  assert.equal(parseInstant("2026-07-02")?.toISOString(), "2026-07-01T22:00:00.000Z");
  assert.equal(pariswall(2026, 3, 29, 3, 30), "2026-03-29T01:30:00.000Z");
  assert.equal(parseInstant("2026-11-02T10:00:00+01:00")?.toISOString(), "2026-11-02T09:00:00.000Z");
  assert.equal(parseInstant("2026-11-02T10:00:00.250Z")?.toISOString(), "2026-11-02T10:00:00.250Z");
  assert.equal(parseInstant("2026-11-02T10:00:00+0530")?.toISOString(), "2026-11-02T04:30:00.000Z");
  for (const empty of [null, undefined, "", "  ", "0000-00-00 00:00:00", "not a date", "2026-13-01 00:00:00"]) {
    assert.equal(parseInstant(empty), null, String(empty));
  }
});

test("calendar days are strings", () => {
  assert.equal(parseDay("2026-12-31"), "2026-12-31");
  assert.equal(parseDay("2026-12-31 23:59:59"), "2026-12-31");
  assert.equal(parseDay("0000-00-00"), null);
  assert.equal(parseDay(""), null);
  assert.equal(parseDay(null), null);
});

function pariswall(y: number, mo: number, d: number, h: number, mi: number): string {
  return parisWallTime(y, mo, d, h, mi).toISOString();
}
