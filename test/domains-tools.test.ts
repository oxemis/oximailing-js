import assert from "node:assert/strict";
import { test } from "node:test";
import { Domain, Language } from "../src/index.ts";
import { assertRoute, form, jsonBody, makeClient, query } from "./helpers.ts";

function domain(name: string): Record<string, unknown> {
  return {
    Domain: name,
    Documentation: "https://auth.example.com/guide",
    SPF_valid: true,
    DKIM_valid: "0",
    TRCK_valid: 1,
    DMARC_valid: true,
    Auth_detail: { TRCK: { TRCK_dns_redirectto: "trk.example.net", TRCK_https: true } },
  };
}

test("getDomains with language and auth detail; [] or 204 when none", async () => {
  const { api, client } = makeClient();
  api.json([domain("example.com"), domain("example.org")]);
  const domains = await client.domainsAPI.getDomains(Language.FR);
  assertRoute(api.last, "GET", "/domains");
  assert.deepEqual(query(api.last), { lng: "fr" });
  assert.equal(domains.length, 2);
  const first = domains[0];
  assert.ok(first instanceof Domain);
  assert.equal(first.domain, "example.com");
  assert.equal(first.spfValid, true);
  assert.equal(first.dkimValid, false);
  assert.equal(first.trckValid, true);
  assert.equal(first.dmarcValid, true);
  assert.deepEqual(first.authDetail, { TRCK: { TRCK_dns_redirectto: "trk.example.net", TRCK_https: true } });

  api.noContent();
  assert.deepEqual(await client.domainsAPI.getDomains(), []);
  assert.deepEqual(query(api.last), {});
});

test("getDomain: object, array of one, or nothing", async () => {
  const { api, client } = makeClient();
  api.json(domain("example.com"));
  const found = await client.domainsAPI.getDomain("example.com");
  assert.equal(found?.domain, "example.com");
  assert.deepEqual(query(api.last), { domain: "example.com" });

  api.json([domain("example.org")]);
  assert.equal((await client.domainsAPI.getDomain("example.org", "en"))?.domain, "example.org");
  assert.deepEqual(query(api.last), { domain: "example.org", lng: "en" });

  api.noContent();
  assert.equal(await client.domainsAPI.getDomain("unknown.example"), null);
  api.json([]);
  assert.equal(await client.domainsAPI.getDomain("unknown.example"), null);
});

test("add, delete, refresh a domain", async () => {
  const { api, client } = makeClient();
  api.ok();
  await client.domainsAPI.addDomain("example.com", "fr");
  assertRoute(api.last, "POST", "/domains");
  assert.deepEqual(query(api.last), { domain: "example.com", lng: "fr" });
  api.ok();
  await client.domainsAPI.deleteDomain("example.com");
  assertRoute(api.last, "DELETE", "/domains");
  assert.deepEqual(query(api.last), { domain: "example.com" });
  api.ok();
  await client.domainsAPI.refreshDomain("example.com");
  assertRoute(api.last, "GET", "/domains/refresh");
  assert.deepEqual(query(api.last), { domain: "example.com" });
});

test("tracking by DNS: JSON body", async () => {
  const { api, client } = makeClient();
  api.ok();
  await client.domainsAPI.setTrackingByDns("example.com", "stats");
  const request = api.last;
  assertRoute(request, "PUT", "/domains/tracking");
  assert.equal(request.headers.get("Content-Type"), "application/json");
  assert.deepEqual(query(request), { domain: "example.com" });
  assert.deepEqual(await jsonBody(request), { method: "dns", subdomain: "stats" });
});

test("tracking by files: JSON body with a real boolean", async () => {
  const { api, client } = makeClient();
  api.ok();
  await client.domainsAPI.setTrackingByFiles("example.com", {
    openPath: "/o.php",
    clickPath: "/c.php",
    unsubPath: "/d.php",
    https: true,
    subdomain: "www",
    lng: "fr",
  });
  assert.deepEqual(query(api.last), { domain: "example.com", lng: "fr" });
  assert.deepEqual(await jsonBody(api.last), {
    method: "files",
    https: true,
    path_open: "/o.php",
    path_click: "/c.php",
    path_unsub: "/d.php",
    subdomain: "www",
  });

  api.ok();
  await client.domainsAPI.setTrackingByFiles("example.com", { openPath: "/o", clickPath: "/c", unsubPath: "/d" });
  assert.deepEqual(await jsonBody(api.last), { method: "files", https: false, path_open: "/o", path_click: "/c", path_unsub: "/d" });
});

test("checkSpf of the domains flattens the groups", async () => {
  const { api, client } = makeClient();
  api.json({
    OK: { "example.com": { SPF_Value: "v=spf1 include:_spf.example.net ~all", Result: "OK", Detail: "SPF Valid" } },
    "OK (with notices)": { "example.net": { SPF_Value: "v=spf1 ~all", Result: "OK (with notices)", Detail: "", Notices: ["n"] } },
    KO: { "example.org": { SPF_Value: "", Result: "KO", Detail: "SPF is invalid", Errors: ["[fatal] no record"] } },
  });
  const checks = await client.domainsAPI.checkSpf();
  assertRoute(api.last, "GET", "/domains/checkspf");
  assert.deepEqual(query(api.last), {});
  assert.equal(checks.length, 3);
  assert.equal(checks[0]?.domain, "example.com");
  assert.equal(checks[0]?.isValid, true);
  assert.equal(checks[1]?.isValid, true);
  assert.deepEqual(checks[1]?.notices, ["n"]);
  assert.equal(checks[2]?.domain, "example.org");
  assert.equal(checks[2]?.isValid, false);
  assert.deepEqual(checks[2]?.errors, ["[fatal] no record"]);

  api.json({});
  assert.deepEqual(await client.domainsAPI.checkSpf("example.com"), []);
  assert.deepEqual(query(api.last), { domain: "example.com" });
});

test("reserved domains", async () => {
  const { api, client } = makeClient();
  api.json([
    {
      Domain: "example-mail.com",
      EmailRedirection: "contact@example.com",
      WebRedirection: "https://www.example.com",
      CreatedAt: "2026-01-10T00:00:00+01:00",
      ExpirationDate: "2027-01-10T00:00:00+01:00",
      Ready: true,
    },
  ]);
  const domains = await client.domainsAPI.getReservedDomains();
  assertRoute(api.last, "GET", "/domains/reserved");
  assert.equal(domains[0]?.domain, "example-mail.com");
  assert.equal(domains[0]?.ready, true);
  assert.equal(domains[0]?.expirationDate?.toISOString(), "2027-01-09T23:00:00.000Z");
  api.noContent();
  assert.deepEqual(await client.domainsAPI.getReservedDomains(), []);
});

test("tools: SPF checker and links checker (HTML posted in the body)", async () => {
  const { api, client } = makeClient();
  api.json({ SPF: "v=spf1 -all", Result: "OK", Errors: [], Notices: ["no mx"] });
  const spf = await client.toolsAPI.checkSpf("example.com");
  assertRoute(api.last, "GET", "/tools/checkspf");
  assert.deepEqual(query(api.last), { domain: "example.com" });
  assert.equal(spf.isValid, true);
  assert.equal(spf.spf, "v=spf1 -all");
  assert.deepEqual(spf.notices, ["no mx"]);

  const html = '<a href="https://www.example.com">x</a>';
  api.json([{ Link: "https://www.example.com", IsFormatValid: true, IsLinkAccessible: false, Scheme: "https", Status: 404 }]);
  const links = await client.toolsAPI.checkLinks(html);
  assertRoute(api.last, "POST", "/tools/checklinks");
  assert.equal(new URL(api.last.url).search, "");
  assert.deepEqual(await form(api.last), { html });
  assert.equal(links[0]?.linkAccessible, false);
  assert.equal(links[0]?.formatValid, true);
  assert.equal(links[0]?.status, 404);

  api.noContent();
  assert.deepEqual(await client.toolsAPI.checkLinks("<p>no link</p>"), []);
});
