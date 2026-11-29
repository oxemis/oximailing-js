import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Attachment,
  CapacityCheckDetail,
  CapacityReason,
  ErrorReason,
  InlineAttachment,
  Message,
  MessageFormat,
  OxiMailingError,
  Recipient,
} from "../src/index.ts";
import { assertRoute, jsonBody, makeClient, query, rejection } from "./helpers.ts";

function message(): Message {
  return new Message({ sender: "news@example.com", subject: "Hello {{Name}}", html: "<p>Hi {{Name}}</p>" });
}

const okAnswer = {
  SendingId: 123456,
  Blocked: { Filtered: [{ Email: "blocked@example.com", Token: "t2" }], Invalid: [] },
  OK: [{ Email: "jane@example.com", Token: "t1" }],
};

test("send serializes the message", async () => {
  const { api, client } = makeClient();
  api.json(okAnswer);
  const msg = message()
    .addRecipient("jane@example.com", "Jane")
    .addCc("cc@example.com")
    .addBcc("bcc1@example.com")
    .addBcc("bcc2@example.com")
    .addReplyTo("reply@example.com")
    .addCustomHeader("X-Ref", "42");
  msg.senderName = "Example";
  msg.campaignName = "Welcome";
  msg.trackEmails = true;
  msg.trackingAccountId = "trk2";
  msg.scheduledDateTime = new Date("2026-12-01T09:00:00Z");

  const sending = await client.sendAPI.send(msg);
  const request = api.last;
  assertRoute(request, "POST", "/send");
  assert.equal(request.headers.get("Content-Type"), "application/json");
  const body = (await jsonBody(request)) as Record<string, unknown>;
  assert.deepEqual(body["Options"], {
    TrackingAccountId: "trk2",
    CampaignName: "Welcome",
    TrackEmails: true,
    AllowDuplicates: false,
    ScheduledDateTime: "2026-12-01T10:00:00+01:00",
    CC: "cc@example.com",
    BCC: "bcc1@example.com;bcc2@example.com",
  });
  assert.deepEqual(body["Message"], {
    From: "news@example.com",
    Format: "html",
    HTML: "<p>Hi {{Name}}</p>",
    Text: "",
    Subject: "Hello {{Name}}",
    FromName: "Example",
    ReplyTo: "reply@example.com",
    Headers: [{ Name: "X-Ref", Value: "42" }],
  });
  assert.deepEqual(body["Recipients"], [{ Email: "jane@example.com", Name: "Jane" }]);
  assert.equal("List" in body, false);

  assert.equal(sending.sendingId, 123456);
  assert.equal(sending.hasSendingId, true);
  assert.deepEqual(sending.okEmails, ["jane@example.com"]);
  assert.deepEqual(sending.ok, [{ email: "jane@example.com", token: "t1" }]);
  assert.deepEqual(sending.filteredEmails, ["blocked@example.com"]);
  assert.deepEqual(sending.invalid, []);
  assert.equal(JSON.stringify(msg), JSON.stringify(body));
});

test("recipient fields do not leak to the next recipient", async () => {
  const { api, client } = makeClient();
  api.json(okAnswer);
  const first = new Recipient("jane@example.com", { name: "Jane", metaData: { Name: "Jane" }, token: "ID1" });
  const second = new Recipient("joe@example.com");
  await client.sendAPI.send(message().addRecipient(first).addRecipient(second));
  const body = (await jsonBody(api.last)) as { Recipients: unknown[] };
  assert.deepEqual(body.Recipients[0], { Email: "jane@example.com", Name: "Jane", MetaData: { Name: "Jane" }, Token: "ID1" });
  assert.deepEqual(body.Recipients[1], { Email: "joe@example.com" });
});

test("the sender name is optional; text format", async () => {
  const { api, client } = makeClient();
  api.json(okAnswer);
  const msg = message().addRecipient("jane@example.com");
  msg.format = MessageFormat.TXT;
  msg.text = "Hi";
  await client.sendAPI.send(msg);
  const body = (await jsonBody(api.last)) as { Message: Record<string, unknown> };
  assert.equal("FromName" in body.Message, false);
  assert.equal(body.Message["Format"], "txt");
  assert.equal(body.Message["Text"], "Hi");
});

test("options: unsubscribe list, new sending, tracking consent link, duplicates", async () => {
  const { api, client } = makeClient();
  api.json(okAnswer);
  const msg = new Message({
    sender: "news@example.com",
    useBlacklist: false,
    newSending: true,
    allowDuplicates: true,
    trackingConsentCustomLink: "https://www.example.com/consent?email={{email}}",
  }).addRecipient("jane@example.com");
  await client.sendAPI.send(msg);
  const options = ((await jsonBody(api.last)) as { Options: Record<string, unknown> }).Options;
  assert.equal(options["UseBlacklist"], false);
  assert.equal(options["NewSending"], true);
  assert.equal(options["AllowDuplicates"], true);
  assert.equal(options["TrackingConsentCustomLink"], "https://www.example.com/consent?email={{email}}");
  assert.equal("ScheduledDateTime" in options, false);
});

test("send to a list", async () => {
  const { api, client } = makeClient();
  api.json(okAnswer);
  await client.sendAPI.send(message().setList(45, "{{FirstName}} {{LastName}}"));
  const body = (await jsonBody(api.last)) as Record<string, unknown>;
  assert.deepEqual(body["List"], { ListId: 45, Name: "{{FirstName}} {{LastName}}" });
  assert.equal("Recipients" in body, false);

  api.json(okAnswer);
  await client.sendAPI.send(message().setList(46));
  assert.deepEqual(((await jsonBody(api.last)) as Record<string, unknown>)["List"], { ListId: 46 });
});

test("a list and named recipients are exclusive (library error, nothing sent)", async () => {
  const { api, client } = makeClient();
  const error = await rejection(client.sendAPI.send(message().setList(45).addRecipient("jane@example.com")));
  assert.ok(error instanceof OxiMailingError);
  assert.equal(error.code, OxiMailingError.CODE_LIBRARY);
  assert.equal(error.reason, ErrorReason.INVALID_ARGUMENT);
  assert.equal(error.httpStatus, null);
  assert.equal(api.requests.length, 0);

  const msg = message().addRecipient("jane@example.com");
  msg.format = "pdf" as never;
  const invalid = await rejection(client.sendAPI.send(msg));
  assert.ok(invalid instanceof OxiMailingError);
  assert.equal(invalid.code, 666);
  assert.equal(invalid.reason, OxiMailingError.REASON_INVALID_ARGUMENT);
});

test("tracking consent, attachments for the message, for one recipient, inline", async () => {
  const { api, client } = makeClient();
  api.json(okAnswer);
  const recipient = new Recipient("jane@example.com", { metaData: { Name: "Jane", trackingConsent: true }, trackingConsent: false });
  recipient.addAttachment(new Attachment("%PDF-1.4", "invoice.pdf"));
  const msg = message()
    .addRecipient(recipient)
    .addAttachment(new Attachment(new Uint8Array([0, 1, 2, 255]), "data.bin"))
    .addAttachment(Attachment.fromBase64(btoa("hello"), "readme.txt", "text/x-readme"))
    .addInlineAttachment(new InlineAttachment(new TextEncoder().encode("PNG").buffer, "logo.png", undefined, "logo"));
  await client.sendAPI.send(msg);
  const body = (await jsonBody(api.last)) as { Recipients: unknown[]; Message: Record<string, unknown> };
  assert.deepEqual(body.Recipients[0], {
    Email: "jane@example.com",
    MetaData: { Name: "Jane", trackingConsent: false },
    Attachments: [{ ContentType: "application/pdf", FileName: "invoice.pdf", B64Content: btoa("%PDF-1.4") }],
  });
  assert.deepEqual(body.Message["Attachments"], [
    { ContentType: "application/octet-stream", FileName: "data.bin", B64Content: "AAEC/w==" },
    { ContentType: "text/x-readme", FileName: "readme.txt", B64Content: btoa("hello") },
  ]);
  assert.deepEqual(body.Message["InlineAttachments"], [{ ContentType: "image/png", FileName: "logo.png", B64Content: btoa("PNG"), CID: "logo" }]);
});

test("attachments from a Blob / File, unique content IDs, UTF-8 content", async () => {
  const file = new File(["é"], "note.txt", { type: "text/plain" });
  const attachment = await Attachment.fromBlob(file);
  assert.equal(attachment.fileName, "note.txt");
  assert.equal(attachment.fileType, "text/plain");
  assert.equal(attachment.size, 2);
  assert.deepEqual(attachment.toJSON(), { ContentType: "text/plain", FileName: "note.txt", B64Content: "w6k=" });

  const inline = await InlineAttachment.fromBlob(new Blob(["x"]), "img.png", undefined, "cid1");
  assert.ok(inline instanceof InlineAttachment);
  assert.equal(inline.fileType, "image/png");
  assert.equal(inline.cid, "cid1");
  const a = new InlineAttachment("x", "a.png");
  const b = new InlineAttachment("x", "b.png");
  assert.notEqual(a.cid, b.cid);

  assert.throws(() => new Attachment("x", ""), OxiMailingError);

  const big = new Uint8Array(100_000).map((_, i) => i % 256);
  const decoded = Uint8Array.from(atob(new Attachment(big, "big.bin").toJSON().B64Content), (c) => c.charCodeAt(0));
  assert.deepEqual(decoded, big);
});

test("a sending without accepted recipient", async () => {
  const { api, client } = makeClient();
  api.json({ Blocked: { Filtered: [], Invalid: [{ Email: "bad@@example.com", Token: "" }] } });
  const sending = await client.sendAPI.send(message().addRecipient("bad@@example.com"));
  assert.equal(sending.hasSendingId, false);
  assert.equal(sending.sendingId, 0);
  assert.deepEqual(sending.ok, []);
  assert.deepEqual(sending.invalidEmails, ["bad@@example.com"]);
});

test("sendMultiple and sendJsonMultiple", async () => {
  const { api, client } = makeClient();
  api.json([okAnswer, { SendingId: 2, Blocked: { Filtered: [], Invalid: [] }, OK: [] }]);
  const results = await client.sendAPI.sendMultiple([message().addRecipient("jane@example.com"), message().addRecipient("joe@example.com")]);
  assert.equal(results.length, 2);
  assert.equal(results[1]?.sendingId, 2);
  const body = await jsonBody(api.last);
  assert.ok(Array.isArray(body));
  assert.equal(body.length, 2);

  assert.deepEqual(await client.sendAPI.sendMultiple([]), []);
  assert.equal(api.requests.length, 1);

  api.json(okAnswer);
  const single = await client.sendAPI.sendJson('{"Message":{}}');
  assert.equal(single.sendingId, 123456);
  assert.equal(await api.last.text(), '{"Message":{}}');

  api.json([okAnswer]);
  await client.sendAPI.sendJson({ Message: { From: "a@example.com" } });
  assert.deepEqual(await jsonBody(api.last), { Message: { From: "a@example.com" } });

  api.noContent();
  const empty = await rejection(client.sendAPI.sendJson("{}"));
  assert.ok(empty instanceof OxiMailingError);
  assert.equal(empty.code, 666);
  assert.equal(empty.reason, ErrorReason.INVALID_RESPONSE);
});

test("data quality and merge fields errors", async () => {
  const { api, client } = makeClient();
  api.json({ Code: 406, Message: "Data quality is too bad.", Reason: "DATA_QUALITY", Details: ["x"] }, 406);
  const error = await rejection(client.sendAPI.send(message().addRecipient("jane@example.com")));
  assert.ok(error instanceof OxiMailingError);
  assert.equal(error.code, 406);
  assert.equal(error.reason, ErrorReason.DATA_QUALITY);
  assert.deepEqual(error.details, ["x"]);
});

test("checkCapacity and checkCapacities", async () => {
  const { api, client } = makeClient();
  api.json({
    CanSend: false,
    Reason: "NOT_ENOUGH_CREDIT_DAY",
    FailedIndex: 0,
    Details: [
      {
        NbMails: 5000,
        Date: "2026-09-01T10:00:00+02:00",
        Available: -1,
        SubscriptionPeriod: { Start: "2026-08-15", End: "2026-09-14" },
        DailyLimit: 20000,
        DailyUsed: 18000,
        DailyRemaining: 2000,
      },
    ],
  });
  const check = await client.sendAPI.checkCapacity(5000, new Date("2026-09-01T08:00:00Z"));
  assertRoute(api.last, "POST", "/send/check");
  assert.deepEqual(await jsonBody(api.last), { NbMails: 5000, ScheduledDateTime: "2026-09-01T10:00:00+02:00" });
  assert.equal(check.canSend, false);
  assert.equal(check.reason, CapacityReason.NOT_ENOUGH_CREDIT_DAY);
  assert.equal(check.failedIndex, 0);
  const detail = check.details[0];
  assert.equal(detail?.available, -1);
  assert.equal(detail?.dailyRemaining, 2000);
  assert.equal(detail?.maxPerSending, CapacityCheckDetail.UNLIMITED, "Missing limits mean no limit.");
  assert.equal(detail?.subscriptionPeriodStart, "2026-08-15");
  assert.equal(detail?.subscriptionPeriodEnd, "2026-09-14");
  assert.equal(detail?.date?.toISOString(), "2026-09-01T08:00:00.000Z");

  api.json({ CanSend: true, Reason: null, FailedIndex: null, Details: [] });
  const ok = await client.sendAPI.checkCapacities([{ nbMails: 600 }, { nbMails: 600, date: null }]);
  assert.equal(ok.canSend, true);
  assert.equal(ok.reason, null);
  assert.deepEqual(await jsonBody(api.last), [{ NbMails: 600 }, { NbMails: 600 }]);

  const empty = await rejection(client.sendAPI.checkCapacities([]));
  assert.ok(empty instanceof OxiMailingError);
  assert.equal(empty.code, 666);
  assert.equal(empty.reason, ErrorReason.INVALID_ARGUMENT);
});

test("scheduled sendings: list and cancel", async () => {
  const { api, client } = makeClient();
  api.json([{ SendingId: "77", ScheduledDateTime: "2026-12-01T10:00:00+01:00", NbMails: 10, Subject: "Hello", From: "news@example.com", Campaign: null }]);
  const scheduled = await client.sendAPI.getScheduled();
  assertRoute(api.last, "GET", "/scheduled");
  assert.equal(scheduled[0]?.sendingId, 77);
  assert.equal(scheduled[0]?.campaign, "");
  assert.equal(scheduled[0]?.nbMails, 10);
  assert.equal(scheduled[0]?.scheduledDateTime?.toISOString(), "2026-12-01T09:00:00.000Z");

  api.ok();
  await client.sendAPI.deleteScheduled(77);
  assertRoute(api.last, "DELETE", "/scheduled");
  assert.deepEqual(query(api.last), { sendingid: "77" });

  api.noContent();
  assert.deepEqual(await client.sendAPI.getScheduled(), []);
});
