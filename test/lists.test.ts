import assert from "node:assert/strict";
import { test } from "node:test";
import { ContactImportMode, OxiMailingError } from "../src/index.ts";
import { assertRoute, form, makeClient, query, rejection } from "./helpers.ts";

function list(id: number): Record<string, unknown> {
  return {
    ListId: id,
    ListName: "Newsletter",
    NbContacts: 200,
    ExtraFields: ["CustomerName", "CustomerId"],
    CreateAt: "2026-01-01T10:00:00+01:00",
    UpdateAt: null,
  };
}

test("getLists, with types and without counts", async () => {
  const { api, client } = makeClient();
  api.json([list(1)]);
  const lists = await client.listsAPI.getLists();
  assertRoute(api.last, "GET", "/lists");
  assert.deepEqual(query(api.last), {});
  assert.equal(lists[0]?.id, 1);
  assert.equal(lists[0]?.name, "Newsletter");
  assert.equal(lists[0]?.nbContacts, 200);
  assert.deepEqual(lists[0]?.extraFields, ["CustomerName", "CustomerId"]);
  assert.equal(lists[0]?.createdAt?.toISOString(), "2026-01-01T09:00:00.000Z");
  assert.equal(lists[0]?.updatedAt, null);

  api.json([
    {
      ListId: 2,
      ListName: "Customers",
      NbContacts: null,
      ExtraFields: [{ key: "CustomerName", label: "Customer name", type: "text" }],
      BaseFields: [{ key: "trackingConsent", label: "Consentement au suivi", type: "boolean" }],
    },
  ]);
  const typed = await client.listsAPI.getLists({ withTypes: true, withCounts: false });
  assert.deepEqual(query(api.last), { withTypes: "true", withCounts: "0" });
  assert.equal(typed[0]?.nbContacts, null);
  assert.deepEqual(typed[0]?.extraFields, ["CustomerName"]);
  assert.deepEqual(typed[0]?.extraFieldDefinitions, [{ key: "CustomerName", label: "Customer name", type: "text" }]);
  assert.equal(typed[0]?.baseFields[0]?.key, "trackingConsent");

  api.noContent();
  assert.deepEqual(await client.listsAPI.getLists(), []);
});

test("getList, and null on 404", async () => {
  const { api, client } = makeClient();
  api.json(list(3));
  assert.equal((await client.listsAPI.getList(3, { withTypes: true }))?.id, 3);
  assertRoute(api.last, "GET", "/lists/3");
  assert.deepEqual(query(api.last), { withTypes: "true" });

  api.json({ Code: 404, Message: "List not found" }, 404);
  assert.equal(await client.listsAPI.getList(99), null);

  api.json({ Code: 500, Message: "Boom" }, 500);
  const error = await rejection(client.listsAPI.getList(99));
  assert.ok(error instanceof OxiMailingError);
  assert.equal(error.code, 500);
});

test("create, rename, delete a list", async () => {
  const { api, client } = makeClient();
  api.json(list(4));
  const created = await client.listsAPI.createList("Newsletter", ["CustomerName", "CustomerId"]);
  assert.equal(created.id, 4);
  assertRoute(api.last, "POST", "/lists");
  assert.deepEqual(await form(api.last), { name: "Newsletter", structure: "CustomerName;CustomerId" });

  api.json(list(5));
  await client.listsAPI.createList("Simple");
  assert.deepEqual(await form(api.last), { name: "Simple" });

  api.json(list(4));
  await client.listsAPI.renameList(4, "Renamed");
  assertRoute(api.last, "POST", "/lists/4/rename");
  assert.deepEqual(await form(api.last), { name: "Renamed" });

  api.ok();
  await client.listsAPI.deleteList(4);
  assertRoute(api.last, "DELETE", "/lists/4");
});

test("getContacts reads the x-contacts-* headers", async () => {
  const { api, client } = makeClient();
  api.json([{ id: 1, email: "jane@example.com", CustomerName: "Jane" }], 200, {
    "x-contacts-from": "50",
    "X-Contacts-To": "51",
    "x-contacts-nbcontacts": "120",
  });
  const page = await client.listsAPI.getContacts(4, { limit: 50, offset: 50 });
  assertRoute(api.last, "GET", "/lists/4/contacts");
  assert.deepEqual(query(api.last), { limit: "50", offset: "50" });
  assert.equal(page.contacts[0]?.["email"], "jane@example.com");
  assert.equal(page.contacts[0]?.["CustomerName"], "Jane");
  assert.equal(page.from, 50);
  assert.equal(page.to, 51);
  assert.equal(page.total, 120);
  assert.equal(page.count, 1);

  api.noContent();
  const empty = await client.listsAPI.getContacts(4);
  assert.deepEqual(query(api.last), {});
  assert.equal(empty.count, 0);
  assert.equal(empty.total, null);
});

test("iterateContacts follows the offset", async () => {
  const { api, client } = makeClient();
  api.json([{ id: 1, email: "a@example.com" }, { id: 2, email: "b@example.com" }], 200, { "x-contacts-nbcontacts": "3" });
  api.json([{ id: 3, email: "c@example.com" }], 200, { "x-contacts-nbcontacts": "3" });
  const emails: unknown[] = [];
  for await (const contact of client.listsAPI.iterateContacts(4, { pageSize: 2 })) emails.push(contact["email"]);
  assert.deepEqual(emails, ["a@example.com", "b@example.com", "c@example.com"]);
  assert.deepEqual(query(api.requests[0] as Request), { limit: "2", offset: "0" });
  assert.deepEqual(query(api.requests[1] as Request), { limit: "2", offset: "2" });
  assert.equal(api.requests.length, 2);
});

test("addContacts in the body, three input forms", async () => {
  const { api, client } = makeClient();
  api.json({ added: 2, invalid: 0, ignored: 1, updated: 0 });
  const result = await client.listsAPI.addContacts(
    4,
    { "jane@example.com": { CustomerName: "Jane" }, "joe@example.com": { CustomerName: "Joe" } },
    ContactImportMode.UPDATE,
  );
  const request = api.last;
  assertRoute(request, "POST", "/lists/4/contacts");
  assert.equal(new URL(request.url).search, "");
  const body = await form(request);
  assert.equal(body["mode"], "update");
  assert.equal(body["contacts"], '{"jane@example.com":{"CustomerName":"Jane"},"joe@example.com":{"CustomerName":"Joe"}}');
  assert.equal(result.added, 2);
  assert.equal(result.ignored, 1);

  api.json({ added: 2 });
  await client.listsAPI.addContacts(4, ["jane@example.com", "joe@example.com"]);
  assert.deepEqual(await form(api.last), { contacts: '["jane@example.com","joe@example.com"]', mode: "ignore" });

  api.json({ added: 2 });
  await client.listsAPI.addContacts(4, [{ Email: "jane@example.com", CustomerName: "Jane" }, "joe@example.com"]);
  assert.equal((await form(api.last))["contacts"], '{"jane@example.com":{"CustomerName":"Jane"},"joe@example.com":{}}');

  const error = await rejection(client.listsAPI.addContacts(4, [{ CustomerName: "No address" }]));
  assert.ok(error instanceof OxiMailingError);
  assert.equal(error.code, 666);
  assert.equal(error.reason, "INVALID_ARGUMENT");
});

test("setTrackingConsent", async () => {
  const { api, client } = makeClient();
  api.json({ added: 0, invalid: 0, ignored: 0, updated: 2, consentKept: 1 });
  const result = await client.listsAPI.setTrackingConsent(4, { "jane@example.com": true, "joe@example.com": false });
  assertRoute(api.last, "POST", "/lists/4/contacts");
  assert.equal(new URL(api.last.url).search, "");
  assert.deepEqual(await form(api.last), {
    contacts: '{"jane@example.com":{"trackingConsent":true},"joe@example.com":{"trackingConsent":false}}',
    mode: "update",
  });
  assert.equal(result.updated, 2);
  assert.equal(result.consentKept, 1);

  api.json({ updated: 1 });
  const other = await client.listsAPI.setTrackingConsent(4, { "jane@example.com": true }, { overwriteRecipientChoice: true });
  assert.equal((await form(api.last))["overwriteRecipientChoice"], "1");
  assert.equal(other.consentKept, 0);

  // From JavaScript, nothing prevents a string: "false" must not be sent as a consent.
  const wrong = { "jane@example.com": "false" } as unknown as Record<string, boolean>;
  const error = await rejection(client.listsAPI.setTrackingConsent(4, wrong));
  assert.ok(error instanceof OxiMailingError);
  assert.equal(error.reason, "INVALID_ARGUMENT");
});

test("deleteContacts", async () => {
  const { api, client } = makeClient();
  api.json({ deleted: 1, not_found: 1 });
  const result = await client.listsAPI.deleteContacts(4, ["jane@example.com", " unknown@example.com "]);
  assertRoute(api.last, "DELETE", "/lists/4/contacts");
  assert.deepEqual(query(api.last), { emails: "jane@example.com;unknown@example.com" });
  assert.equal(result.deleted, 1);
  assert.equal(result.notFound, 1);
});
