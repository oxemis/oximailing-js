import assert from "node:assert/strict";
import { test } from "node:test";
import { CallbacksAPI, TrackingAccount, User, UserFeature } from "../src/index.ts";
import { assertRoute, form, makeClient, query } from "./helpers.ts";

test("getUser reads every field", async () => {
  const { api, client } = makeClient();
  api.json({
    CompanyName: "Example Inc.",
    Credits: "1500",
    AICredits: 20,
    CreditsValidBefore: "2026-12-31",
    DailyLimit: 20000,
    Subscription: 100000,
    SubscriptionValidFrom: "2026-12-01",
    SubscriptionValidBefore: "2027-11-30 00:00:00",
    SubscriptionUsedThisMonth: 1234,
    SubscriptionRenewDay: 15,
    Features: ["RecipientAttachments"],
    DedicatedIp: "192.0.2.10",
    DedicatedDomain: null,
    PremiumValidBefore: "2027-01-31",
    TrackingAccounts: [
      { ID: "trk1", Caption: "Newsletter" },
      { ID: "trk2", Caption: "" },
    ],
    SMTPAccess: { Active: true, Server: "smtp.example.com" },
    ScheduledMaintenance: { Start: "2026-12-05T22:00:00+01:00", End: "2026-12-05T23:00:00+01:00" },
    SomethingNew: "ignored",
  });
  const user = await client.userAPI.getUser();
  assertRoute(api.last, "GET", "/user");
  assert.ok(user instanceof User);
  assert.equal(user.companyName, "Example Inc.");
  assert.equal(user.credits, 1500);
  assert.equal(user.aiCredits, 20);
  assert.equal(user.dailyLimit, 20000);
  assert.equal(user.subscription, 100000);
  assert.equal(user.subscriptionUsedThisMonth, 1234);
  assert.equal(user.subscriptionRenewDay, 15);
  assert.equal(user.dedicatedIp, "192.0.2.10");
  assert.equal(user.dedicatedDomain, null);
  assert.ok(user.hasFeature(UserFeature.RECIPIENT_ATTACHMENTS));
  assert.ok(user.hasFeature("recipientattachments"));
  assert.deepEqual(user.features, ["RecipientAttachments"]);
  assert.equal(user.smtpAccessActive, true);
  assert.equal(user.smtpAccessServer, "smtp.example.com");
  assert.ok(user.trackingAccounts[0] instanceof TrackingAccount);
  assert.equal(user.trackingAccounts[0]?.id, "trk1");
  assert.equal(user.trackingAccounts[1]?.caption, "");
  // Calendar days: strings, no time zone
  assert.equal(user.creditsValidBefore, "2026-12-31");
  assert.equal(user.subscriptionValidFrom, "2026-12-01");
  assert.equal(user.subscriptionValidBefore, "2027-11-30");
  assert.equal(user.premiumValidBefore, "2027-01-31");
  assert.equal(user.scheduledMaintenanceStart?.toISOString(), "2026-12-05T21:00:00.000Z");
  assert.equal(user.scheduledMaintenanceEnd?.toISOString(), "2026-12-05T22:00:00.000Z");
});

test("null and missing fields of the user do not fail", async () => {
  const { api, client } = makeClient();
  api.json({
    companyname: "lower case keys",
    Credits: null,
    CreditsValidBefore: null,
    DedicatedIp: "",
    SubscriptionRenewDay: null,
    TrackingAccounts: [],
    SMTPAccess: { Active: false, Server: "smtp.example.com" },
  });
  const user = await client.userAPI.getUser();
  assert.equal(user.companyName, "lower case keys");
  assert.equal(user.credits, 0);
  assert.equal(user.creditsValidBefore, null);
  assert.equal(user.dedicatedIp, null);
  assert.equal(user.subscriptionRenewDay, null);
  assert.equal(user.subscription, 0);
  assert.equal(user.dailyLimit, null);
  assert.deepEqual(user.features, []);
  assert.equal(user.hasFeature(UserFeature.RECIPIENT_ATTACHMENTS), false);
  assert.equal(user.smtpAccessActive, false);
  assert.equal(user.smtpAccessServer, null, "the server is only read when the SMTP access is active");
  assert.equal(user.scheduledMaintenanceStart, null);
});

test("senders in one call, and on 204", async () => {
  const { api, client } = makeClient();
  api.json({ OK: ["sender@example.com"], PENDING: ["new@example.com"] });
  const senders = await client.sendersAPI.getSenders();
  assertRoute(api.last, "GET", "/senders");
  assert.deepEqual(senders.validated, ["sender@example.com"]);
  assert.deepEqual(senders.pending, ["new@example.com"]);

  api.json({ OK: ["sender@example.com"], PENDING: [] });
  assert.deepEqual(await client.sendersAPI.getValidatedSenders(), ["sender@example.com"]);
  api.json({ OK: [], PENDING: ["new@example.com"] });
  assert.deepEqual(await client.sendersAPI.getPendingSenders(), ["new@example.com"]);

  api.noContent();
  assert.deepEqual(await client.sendersAPI.getValidatedSenders(), []);
  api.noContent();
  assert.deepEqual(await client.sendersAPI.getPendingSenders(), []);
});

test("add a sender in the body, delete it", async () => {
  const { api, client } = makeClient();
  api.ok();
  await client.sendersAPI.addSender("new@example.com", "fr");
  const request = api.last;
  assertRoute(request, "POST", "/senders");
  assert.match(request.headers.get("Content-Type") ?? "", /^application\/x-www-form-urlencoded/);
  assert.deepEqual(await form(request), { email: "new@example.com", lng: "fr" });
  assert.equal(new URL(request.url).search, "", "The address must not be in the URL.");

  api.ok();
  await client.sendersAPI.addSender("other@example.com");
  assert.equal((await form(api.last))["lng"], "en");

  api.ok();
  await client.sendersAPI.deleteSender("new@example.com");
  assertRoute(api.last, "DELETE", "/senders");
  assert.deepEqual(query(api.last), { email: "new@example.com" });
});

test("tracking accounts: list and rename", async () => {
  const { api, client } = makeClient();
  api.json([{ ID: "trk1", Caption: "Newsletter" }]);
  const accounts = await client.trackingAccountsAPI.getTrackingAccounts();
  assertRoute(api.last, "GET", "/trackingaccounts");
  assert.equal(accounts[0]?.id, "trk1");
  assert.equal(accounts[0]?.caption, "Newsletter");

  api.ok();
  await client.trackingAccountsAPI.renameTrackingAccount("trk1", "Brand A");
  assertRoute(api.last, "POST", "/trackingaccounts");
  assert.deepEqual(await form(api.last), { trackingaccountid: "trk1", caption: "Brand A" });
});

test("callbacks: get, set, delete", async () => {
  const { api, client } = makeClient();
  api.json({ URL: "https://www.example.com/callback", MinInterval: 600, LastOK: "2026-11-28T10:00:00+01:00" });
  const callback = await client.callbacksAPI.getCallback("trk2");
  assertRoute(api.last, "GET", "/callbacks");
  assert.deepEqual(query(api.last), { trackingaccountid: "trk2" });
  assert.equal(callback?.url, "https://www.example.com/callback");
  assert.equal(callback?.minIntervalSeconds, 600);
  assert.equal(callback?.lastOk?.toISOString(), "2026-11-28T09:00:00.000Z");

  api.noContent();
  assert.equal(await client.callbacksAPI.getCallback(), null);
  assert.deepEqual(query(api.last), {});

  api.ok();
  await client.callbacksAPI.setCallback("https://www.example.com/callback", { minIntervalSeconds: CallbacksAPI.MIN_INTERVAL_SECONDS });
  assertRoute(api.last, "POST", "/callbacks");
  assert.deepEqual(await form(api.last), { url: "https://www.example.com/callback", mininterval: "300" });

  api.ok();
  await client.callbacksAPI.setCallback("https://www.example.com/callback", { trackingAccountId: "trk2" });
  assert.deepEqual(await form(api.last), { url: "https://www.example.com/callback", trackingaccountid: "trk2" });

  api.ok();
  await client.callbacksAPI.deleteCallback("trk2");
  assertRoute(api.last, "DELETE", "/callbacks");
  assert.deepEqual(query(api.last), { trackingaccountid: "trk2" });
});
