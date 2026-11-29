import assert from "node:assert/strict";
import { test } from "node:test";
import { BounceType, UnsubscribeSource } from "../src/index.ts";
import { assertRoute, jsonBody, makeClient, query } from "./helpers.ts";

test("add and remove send the addresses in a JSON body (Emails)", async () => {
  // Before 1.2.0 of the PHP library, "email" was sent instead of "emails": the API always answered 400.
  const { api, client } = makeClient();
  api.ok();
  await client.blacklistsAPI.addEmails("jane@example.com", "trk2");
  let request = api.last;
  assertRoute(request, "POST", "/blacklists");
  assert.equal(request.headers.get("Content-Type"), "application/json");
  assert.deepEqual(await jsonBody(request), { Emails: ["jane@example.com"] });
  assert.deepEqual(query(request), { trackingaccountid: "trk2" });

  api.ok();
  await client.blacklistsAPI.removeEmails(["jane@example.com"]);
  request = api.last;
  assertRoute(request, "DELETE", "/blacklists");
  assert.deepEqual(await jsonBody(request), { Emails: ["jane@example.com"] });
  assert.equal(new URL(request.url).search, "");

  api.ok();
  await client.blacklistsAPI.addEmails("a@example.com; b@example.com;");
  assert.deepEqual(await jsonBody(api.last), { Emails: ["a@example.com", "b@example.com"] });

  api.ok();
  await client.bouncesAPI.addEmails(["old@example.com"]);
  assertRoute(api.last, "POST", "/bounces");
  assert.deepEqual(await jsonBody(api.last), { Emails: ["old@example.com"] });
  assert.equal(new URL(api.last.url).search, "");

  api.ok();
  await client.bouncesAPI.removeEmails("old@example.com");
  assertRoute(api.last, "DELETE", "/bounces");
  assert.deepEqual(await jsonBody(api.last), { Emails: ["old@example.com"] });
});

test("unsubscribe list: page with details and sync counters", async () => {
  const { api, client } = makeClient();
  api.json({
    query: { "x-oximailing-cs": "7", "x-oximailing-lastid": "99", "x-oximailing-details": "1" },
    data: [
      { Id: 1, Email: "jane@example.com", DateAdded: "2026-11-01T10:00:00+01:00", Source: "link" },
      { Id: 2, Email: "joe@example.com", DateAdded: null, Source: null },
    ],
  });
  const page = await client.blacklistsAPI.getEntries({ limit: 2, details: true });
  assertRoute(api.last, "GET", "/blacklists");
  assert.deepEqual(query(api.last), { limit: "2", details: "1" });
  assert.equal(page.syncVersion, "7");
  assert.equal(page.lastId, 99);
  assert.equal(page.maxId, 2);
  assert.equal(page.count, 2);
  assert.equal(page.detailsComplete, true);
  assert.deepEqual(page.emails, ["jane@example.com", "joe@example.com"]);
  assert.equal(page.entries[0]?.source, UnsubscribeSource.LINK);
  assert.equal(page.entries[0]?.dateAdded?.toISOString(), "2026-11-01T09:00:00.000Z");
  assert.equal(page.entries[1]?.source, null);
  assert.equal(page.entries[1]?.dateAdded, null);

  api.json({ query: [], data: [{ Id: 13, Email: "new@example.com" }] });
  const next = await client.blacklistsAPI.getEntries({ lastId: 12, trackingAccountId: "trk2" });
  assert.deepEqual(query(api.last), { lastid: "12", trackingaccountid: "trk2" });
  assert.equal(next.detailsComplete, null);
  assert.equal(next.syncVersion, null);

  api.noContent();
  const empty = await client.blacklistsAPI.getEntries();
  assert.deepEqual(query(api.last), {});
  assert.equal(empty.count, 0);
  assert.equal(empty.maxId, null);
});

test("iterateEntries follows the cursor", async () => {
  const { api, client } = makeClient();
  api.json({ query: {}, data: [{ Id: 1, Email: "a@example.com" }, { Id: 2, Email: "b@example.com" }] });
  api.json({ query: {}, data: [{ Id: 3, Email: "c@example.com" }] });
  const emails: string[] = [];
  for await (const entry of client.blacklistsAPI.iterateEntries({ pageSize: 2, trackingAccountId: "trk2" })) emails.push(entry.email);
  assert.deepEqual(emails, ["a@example.com", "b@example.com", "c@example.com"]);
  assert.deepEqual(query(api.requests[0] as Request), { limit: "2", trackingaccountid: "trk2" });
  assert.deepEqual(query(api.requests[1] as Request), { lastid: "2", limit: "2", trackingaccountid: "trk2" });

  api.json({ query: {}, data: [{ Id: 5, Email: "a@example.com" }] });
  const bounces: string[] = [];
  for await (const entry of client.bouncesAPI.iterateEntries({ pageSize: 10, details: true })) bounces.push(entry.email);
  assert.deepEqual(bounces, ["a@example.com"]);
  assert.deepEqual(query(api.last), { limit: "10", details: "1" });
});

test("sync info of every tracking account", async () => {
  const { api, client } = makeClient();
  api.json({
    Accounts: [
      { Id: "trk1", Caption: "Newsletter", Cs: "4", LastId: 120 },
      { Id: "trk2", Caption: "Old", Cs: null, LastId: 0, Error: "Tracking server unavailable" },
    ],
  });
  const infos = await client.blacklistsAPI.getSyncInfo({ force: true });
  assert.deepEqual(query(api.last), { info: "1", force: "1" });
  assert.equal(infos[0]?.syncVersion, "4");
  assert.equal(infos[0]?.lastId, 120);
  assert.equal(infos[0]?.hasError, false);
  assert.equal(infos[1]?.syncVersion, null);
  assert.equal(infos[1]?.hasError, true);

  api.json({ Accounts: [] });
  await client.blacklistsAPI.getSyncInfo();
  assert.deepEqual(query(api.last), { info: "1" });
});

test("bounce list with details and force", async () => {
  const { api, client } = makeClient();
  api.json({
    query: { "x-oximailing-cs": "2", "x-oximailing-lastid": "5", "x-oximailing-details": "0" },
    data: [{ Id: 5, Email: "old@example.com", DateAdded: "2026-10-01 12:00:00", Type: "hard", Reason: "user unknown" }],
  });
  const page = await client.bouncesAPI.getEntries({ limit: 100, details: true, force: true });
  assertRoute(api.last, "GET", "/bounces");
  assert.deepEqual(query(api.last), { limit: "100", details: "1", force: "1" });
  assert.equal(page.detailsComplete, false);
  const entry = page.entries[0];
  assert.equal(entry?.type, BounceType.HARD);
  assert.equal(entry?.reason, "user unknown");
  // "Y-m-d H:i:s" without offset: Paris time (UTC+2 in October)
  assert.equal(entry?.dateAdded?.toISOString(), "2026-10-01T10:00:00.000Z");
});

test("complaints tolerate null dates; [] on 204", async () => {
  const { api, client } = makeClient();
  api.json([
    {
      SendingId: 42,
      Email: "jane@example.com",
      FromName: "Example",
      FromMail: "news@example.com",
      Subject: "Hello",
      MessageDate: null,
      ComplaintDate: "2026-11-02T08:00:00+01:00",
      ComplaintOperator: "Orange",
    },
  ]);
  const complaints = await client.complaintsAPI.getComplaints();
  assertRoute(api.last, "GET", "/complaints");
  assert.equal(complaints[0]?.sendingId, 42);
  assert.equal(complaints[0]?.messageDate, null);
  assert.equal(complaints[0]?.complaintDate?.toISOString(), "2026-11-02T07:00:00.000Z");
  assert.equal(complaints[0]?.complaintOperator, "Orange");
  api.noContent();
  assert.deepEqual(await client.complaintsAPI.getComplaints(), []);
});
