import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { ErrorReason, OxiMailingClient, OxiMailingError, VERSION } from "../src/index.ts";
import { makeClient, MockApi, query, rejection } from "./helpers.ts";

test("standard Basic authentication, User-Agent and headers", async () => {
  const { api, client } = makeClient();
  api.json({ CompanyName: "Example" });
  await client.userAPI.getUser();

  const request = api.last;
  assert.equal(request.headers.get("Authorization"), `Basic ${btoa("login:password")}`);
  const environment = typeof navigator !== "undefined" && navigator.userAgent ? navigator.userAgent : "JavaScript";
  assert.equal(request.headers.get("User-Agent"), `oximailing-js/${VERSION} (${environment})`);
  assert.match(request.headers.get("User-Agent") ?? "", /^oximailing-js\/\d+\.\d+\.\d+ \((Node\.js|Deno|Bun)\/[^)]+\)$/);
  assert.equal(request.headers.get("Accept"), "application/json");
  assert.equal(request.url, "https://api.oximailing.com/user");
  assert.equal(client.getAuth(), btoa("login:password"));
  assert.equal(client.getBaseUrl(), "https://api.oximailing.com");
  assert.equal(client.getUserAgent(), request.headers.get("User-Agent"));
});

test("non-ASCII credentials are encoded in UTF-8", async () => {
  const api = new MockApi();
  const client = new OxiMailingClient("léa", "pässword", { fetch: api.fetch });
  api.json({});
  await client.userAPI.getUser();
  const encoded = api.last.headers.get("Authorization")?.slice(6) ?? "";
  const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
  assert.equal(new TextDecoder().decode(bytes), "léa:pässword");
});

test("the version matches package.json and jsr.json", async () => {
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  const jsr = JSON.parse(await readFile(new URL("../jsr.json", import.meta.url), "utf8")) as { version: string };
  assert.equal(VERSION, pkg.version);
  assert.equal(VERSION, jsr.version);
});

test("options: base URL and User-Agent suffix", async () => {
  const { api, client } = makeClient({ baseUrl: "https://api.example.com/", userAgent: "MyApp/2.0" });
  api.json({ CompanyName: "Example" });
  await client.userAPI.getUser();
  assert.equal(api.last.url, "https://api.example.com/user");
  assert.match(api.last.headers.get("User-Agent") ?? "", new RegExp(`^oximailing-js/${VERSION} \\([^)]+\\) MyApp/2\\.0$`));
});

test("unknown or invalid options are refused with a TypeError", () => {
  assert.throws(() => new OxiMailingClient("l", "p", { timout: 3 } as never), TypeError);
  assert.throws(() => new OxiMailingClient("l", "p", { timeout: -1 }), TypeError);
  assert.throws(() => new OxiMailingClient("l", "p", { maxRetries: 1.5 }), TypeError);
  assert.throws(() => new OxiMailingClient("l", "p", { baseUrl: "" }), TypeError);
});

test("the global fetch is used by default, looked up at call time", async () => {
  const api = new MockApi();
  const original = globalThis.fetch;
  globalThis.fetch = api.fetch as typeof fetch;
  try {
    const client = new OxiMailingClient("login", "password");
    api.json({ CompanyName: "Global" });
    assert.equal((await client.userAPI.getUser()).companyName, "Global");
  } finally {
    globalThis.fetch = original;
  }
});

test("components share one transport", async () => {
  const { api, client } = makeClient();
  api.json({ CompanyName: "Example" }).json({ OK: [], PENDING: [] });
  await client.userAPI.getUser();
  await client.sendersAPI.getSenders();
  assert.equal(api.requests.length, 2);
});

test("HTTP 429 is retried, honouring Retry-After", async () => {
  const { api, client } = makeClient({ maxRetries: 2 });
  api
    .json({ Code: 429, Message: "Too many requests" }, 429, { "Retry-After": "0" })
    .json({ Code: 429, Message: "Too many requests" }, 429, { "Retry-After": "0" })
    .json({ CompanyName: "Example" });
  assert.equal((await client.userAPI.getUser()).companyName, "Example");
  assert.equal(api.requests.length, 3);
});

test("HTTP 429 after the retries becomes an error", async () => {
  const { api, client } = makeClient({ maxRetries: 1 });
  api
    .json({ Code: 429, Message: "Too many requests" }, 429, { "Retry-After": "0" })
    .json({ Code: 429, Message: "Too many requests" }, 429, { "Retry-After": "0" });
  const error = await rejection(client.userAPI.getUser());
  assert.ok(error instanceof OxiMailingError);
  assert.equal(error.code, 429);
  assert.equal(error.httpStatus, 429);
  assert.equal(error.message, "Too many requests");
  assert.equal(error.reason, null);
  assert.equal(api.requests.length, 2);
});

test("a JSON body is resent unchanged on a retry", async () => {
  const { api, client } = makeClient({ maxRetries: 1 });
  api.json({}, 429, { "Retry-After": "0" }).ok();
  await client.bouncesAPI.addEmails(["old@example.com"]);
  assert.equal(await api.requests[1]?.text(), '{"Emails":["old@example.com"]}');
});

test("a network error becomes an OxiMailingError", async () => {
  const { api, client } = makeClient();
  const cause = new TypeError("fetch failed: getaddrinfo ENOTFOUND api.oximailing.com");
  api.error(cause);
  const error = await rejection(client.userAPI.getUser());
  assert.ok(error instanceof OxiMailingError);
  assert.equal(error.name, "OxiMailingError");
  assert.equal(error.code, 0);
  assert.equal(error.httpStatus, null);
  assert.equal(error.isNetworkError, true);
  assert.equal(error.cause, cause);
  assert.equal(error.responseBody, null);
  assert.equal(error.reason, null);
});

test("a timeout is a network error", async () => {
  const fetchFn = (_input: string | URL | Request, init?: RequestInit): Promise<Response> =>
    new Promise((resolve, reject) => {
      // A slow server: this timer also keeps the event loop alive (the timer of AbortSignal.timeout does not).
      const slow = setTimeout(() => resolve(new Response("{}")), 5000);
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(slow);
        reject(init.signal?.reason);
      });
    });
  const client = new OxiMailingClient("login", "password", { timeout: 20, fetch: fetchFn });
  const error = await rejection(client.userAPI.getUser());
  assert.ok(error instanceof OxiMailingError);
  assert.equal(error.isNetworkError, true);
  assert.equal((error.cause as Error).name, "TimeoutError");
});

test("an API error keeps Reason and Details (keys without case)", async () => {
  const { api, client } = makeClient();
  api.json(
    { code: 400, message: "Unknown merge fields: {{Name}}.", reason: "UNKNOWN_MERGE_FIELDS", details: [{ Field: "Name", MissingFor: 2 }] },
    400,
  );
  const error = await rejection(client.userAPI.getUser());
  assert.ok(error instanceof OxiMailingError);
  assert.equal(error.code, 400);
  assert.equal(error.message, "Unknown merge fields: {{Name}}.");
  assert.equal(error.reason, ErrorReason.UNKNOWN_MERGE_FIELDS);
  assert.equal(error.reason, OxiMailingError.REASON_UNKNOWN_MERGE_FIELDS);
  assert.deepEqual(error.details, [{ Field: "Name", MissingFor: 2 }]);
  assert.ok(error.responseBody?.includes("MissingFor"));
  assert.equal(error.isNetworkError, false);
});

test("a 401 carries its reason", async () => {
  const { api, client } = makeClient();
  api.json({ Code: 401, Message: "Unauthorized", Reason: "TOKEN_INVALID" }, 401);
  const error = await rejection(client.userAPI.getUser());
  assert.ok(error instanceof OxiMailingError);
  assert.equal(error.reason, "TOKEN_INVALID");
});

test("an error without JSON body uses the status text", async () => {
  const { api, client } = makeClient();
  api.raw("<html>Bad gateway</html>", 502);
  const error = await rejection(client.userAPI.getUser());
  assert.ok(error instanceof OxiMailingError);
  assert.equal(error.code, 502);
  assert.equal(error.message, "HTTP error 502");
  assert.equal(error.responseBody, "<html>Bad gateway</html>");
  assert.equal(error.reason, null);

  api.raw("", 503, {});
  const unavailable = await rejection(client.historyAPI.getLogs("jane@example.com"));
  assert.ok(unavailable instanceof OxiMailingError);
  assert.equal(unavailable.httpStatus, 503);
});

test("an answer that is not JSON is a library error (666)", async () => {
  const { api, client } = makeClient();
  api.raw("not json");
  const error = await rejection(client.userAPI.getUser());
  assert.ok(error instanceof OxiMailingError);
  assert.equal(error.code, OxiMailingError.CODE_LIBRARY);
  assert.equal(error.code, 666);
  assert.equal(error.httpStatus, 200);
  assert.equal(error.responseBody, "not json");
  assert.equal(error.reason, ErrorReason.INVALID_RESPONSE);
  assert.equal(error.isNetworkError, false);
});

test("an empty JSON array is an answer, not an error; 204 is empty", async () => {
  const { api, client } = makeClient();
  api.json([]);
  assert.deepEqual(await client.listsAPI.getLists(), []);
  api.noContent();
  assert.deepEqual(await client.listsAPI.getLists(), []);
  api.raw("   ", 200);
  assert.deepEqual(await client.complaintsAPI.getComplaints(), []);
});

test("query parameters: absent values are dropped", async () => {
  const { api, client } = makeClient();
  api.json({ query: {}, data: [] });
  await client.blacklistsAPI.getEntries({ trackingAccountId: "" });
  assert.deepEqual(query(api.last), {});
  assert.equal(new URL(api.last.url).search, "");
});

test("objects are serializable and keep the raw data", async () => {
  const { api, client } = makeClient();
  api.json({ CompanyName: "Example", SomethingNew: "kept", ScheduledMaintenance: { Start: "2026-12-05T22:00:00+01:00" } });
  const user = await client.userAPI.getUser();
  const json = JSON.parse(JSON.stringify(user)) as Record<string, unknown>;
  assert.equal(json["companyName"], "Example");
  assert.equal(json["scheduledMaintenanceStart"], "2026-12-05T21:00:00.000Z");
  assert.equal(user.getRawData()["SomethingNew"], "kept");
  assert.equal("SomethingNew" in json, false);
});
