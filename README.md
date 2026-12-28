# Official OxiMailing TypeScript / JavaScript client

![MIT License](https://img.shields.io/badge/license-MIT-007EC7.svg?style=flat-square)
![Current Version](https://img.shields.io/badge/version-1.1.0-green.svg)

This repository contains the official TypeScript / JavaScript client for the [OxiMailing API](https://api.oximailing.com/doc/).
You don't need to know the API to use it: every route is wrapped in a documented, typed method.

It runs on **Node.js 18+, Deno, Bun** and serverless runtimes (**Supabase Edge Functions**, Vercel, Cloudflare Workers):
it only uses standard Web APIs (`fetch`, `FormData`, `Blob`, `Intl`...) and has **no dependency**.

OxiMailing lets you **send your emails quickly and easily, in the best possible conditions**: transactional
emails, newsletters and large campaigns, with a strong focus on **deliverability**. Founded in 2004, we're a
small team recognized for the quality of our support and expertise.

To get started, create an account and request your free credits on [account.oxemis.com](https://account.oxemis.com/).

## Table of contents

- [Requirements](#requirements)
- [Installation](#installation)
- [Quick start](#quick-start)
- [Runtimes: Node, Deno, Bun, Supabase Edge Functions](#runtimes-node-deno-bun-supabase-edge-functions)
- [Client options](#client-options)
- [Error handling](#error-handling)
- [Your account](#your-account)
- [Senders](#senders)
- [Domains](#domains)
- [Sending emails](#sending-emails)
  - [Personalized messages](#personalized-messages)
  - [Attachments and inline images](#attachments-and-inline-images)
  - [Attachments for one recipient](#attachments-for-one-recipient)
  - [Special links: unsubscribe, tracking consent, links not tracked](#special-links-unsubscribe-tracking-consent-links-not-tracked)
  - [Options of a sending](#options-of-a-sending)
  - [Sending to a contact list](#sending-to-a-contact-list)
  - [Scheduling, checking the capacity, several sendings](#scheduling-checking-the-capacity-several-sendings)
- [Contact lists](#contact-lists)
- [Unsubscribe lists and bounce list](#unsubscribe-lists-and-bounce-list)
- [Spam complaints](#spam-complaints)
- [Tracking: events, statistics, reports](#tracking-events-statistics-reports)
- [Tracking accounts](#tracking-accounts)
- [Callbacks](#callbacks)
- [History and delivery logs](#history-and-delivery-logs)
- [Tools](#tools)
- [Cloud](#cloud)
- [Pagination](#pagination)
- [Dates](#dates)
- [Links](#links)
- [Contribute](#contribute)

## Requirements

- Node.js **18** or higher, Deno, Bun, or any runtime with a standard `fetch`.
- An OxiMailing API key (login and password), created in your [OxiMailing account](https://account.oxemis.com).

## Installation

```bash
npm install @oxemis/oximailing        # or: pnpm add / yarn add / bun add @oxemis/oximailing
deno add jsr:@oxemis/oximailing       # Deno, from JSR
```

The package is ESM only and ships its TypeScript declarations.

## Quick start

Store your API key in environment variables:

```bash
export OXIMAILING_API_LOGIN='your API login'
export OXIMAILING_API_PWD='your API password'
```

Then create the client and send your first email:

```ts
import { Message, OxiMailingClient } from "@oxemis/oximailing";

const client = new OxiMailingClient(process.env.OXIMAILING_API_LOGIN!, process.env.OXIMAILING_API_PWD!);

const message = new Message({
  sender: "support@example.com", // must be a validated sender (see "Senders")
  senderName: "Your company",
  subject: "Hello world!",
  html: "<p>Hi there! This is my first email sent with @oxemis/oximailing.</p>",
})
  .addRecipient("joe@example.com")
  .addRecipient("jane@example.com");

const sending = await client.sendAPI.send(message);
console.log(`Sending ID: ${sending.sendingId}`);
```

OxiMailing sends **2 emails**, one to joe@example.com and one to jane@example.com: Joe doesn't see Jane and
vice versa.

Every method is `async` and returns typed objects whose fields are `readonly` properties; they can be logged or
serialized with `JSON.stringify()`. The examples below assume `client` is created as above.

## Runtimes: Node, Deno, Bun, Supabase Edge Functions

**Node.js** (18+) and **Bun**: as in the quick start.

**Deno**:

```ts
import { Message, OxiMailingClient } from "jsr:@oxemis/oximailing"; // or "npm:@oxemis/oximailing"

const client = new OxiMailingClient(Deno.env.get("OXIMAILING_API_LOGIN")!, Deno.env.get("OXIMAILING_API_PWD")!);
console.log((await client.userAPI.getUser()).credits);
```

**Supabase Edge Functions** (Deno): store the key with `supabase secrets set OXIMAILING_API_LOGIN=... OXIMAILING_API_PWD=...`, then:

```ts
// supabase/functions/send-welcome/index.ts
import { Message, OxiMailingClient, OxiMailingError, Recipient } from "jsr:@oxemis/oximailing";

const client = new OxiMailingClient(Deno.env.get("OXIMAILING_API_LOGIN")!, Deno.env.get("OXIMAILING_API_PWD")!, {
  userAgent: "my-app/1.0",
});

Deno.serve(async (req) => {
  const { email, firstName } = await req.json();
  try {
    const sending = await client.sendAPI.send(
      new Message({
        sender: "welcome@example.com",
        subject: "Welcome {{FirstName}}!",
        html: "<p>Hello {{FirstName}}, thanks for joining us.</p>",
      }).addRecipient(new Recipient(email, { metaData: { FirstName: firstName } })),
    );
    return Response.json({ sendingId: sending.sendingId });
  } catch (e) {
    const status = e instanceof OxiMailingError && e.httpStatus !== null ? e.httpStatus : 500;
    return Response.json({ error: String(e) }, { status });
  }
});
```

**Cloudflare Workers** and **Vercel** (Edge or Node): same code, with the secrets of the
platform.

Files of the disk are read by your runtime and given as bytes: `await readFile(path)` (Node, `node:fs/promises`),
`await Deno.readFile(path)` (Deno), `await Bun.file(path).bytes()` (Bun). A `File` or a `Blob` (upload of a form) is
accepted too.

## Client options

The constructor accepts an optional third parameter:

```ts
const client = new OxiMailingClient(login, password, {
  timeout: 30_000,        // maximum duration of a request, in MILLISECONDS (default 30000; 0 = no limit)
  maxRetries: 3,          // retries on HTTP 429 "too many requests" (default 3)
  userAgent: "MyApp/2.1", // appended to the User-Agent header: "oximailing-js/1.1.0 (Node.js/22) MyApp/2.1"
  // baseUrl: "https://api.oximailing.com",
  // fetch: myFetch,      // a function compatible with fetch: tests, proxies, logging
});
```

The API accepts **10 requests per second** per IP address. When it answers HTTP 429, the library waits for the
delay given by the `Retry-After` header (30 seconds at most) and tries again, up to `maxRetries` times.

The User-Agent tells our support which runtime you use: `navigator.userAgent` when the runtime has it
(`Node.js/22`, `Deno/2.9.8`, `Bun/1.2.0`, `Cloudflare-Workers`), `JavaScript` otherwise.

All the components share one HTTP transport. An unknown or invalid option throws a `TypeError`.

For your tests, pass a fake `fetch`:

```ts
const client = new OxiMailingClient("login", "password", {
  fetch: async (url, init) => Response.json({ CompanyName: "Test" }),
});
```

## Error handling

Every method throws an `OxiMailingError` on failure:

```ts
import { ErrorReason, OxiMailingError } from "@oxemis/oximailing";

try {
  await client.sendAPI.send(message);
} catch (e) {
  if (!(e instanceof OxiMailingError)) throw e;
  console.log(e.code);         // HTTP status (400, 401, 403, 404, 406...), 0 for a network error, 666 for an error of the library
  console.log(e.message);      // message of the API
  if (e.reason === ErrorReason.UNKNOWN_MERGE_FIELDS) {
    // {{fields}} of the message are missing in the MetaData of some recipients
    console.log(e.details);    // [{ Field: "FirstName", MissingFor: 12 }, ...]
  }
  if (e.reason === ErrorReason.DATA_QUALITY) {
    // too many invalid or filtered recipients: the sending was refused
  }
  // e.httpStatus, e.responseBody, e.isNetworkError, e.cause (original error of a network error)
}
```

| `code` | Meaning |
|---|---|
| HTTP status (400, 401, 403...) | Error returned by the API; `httpStatus` is the same, `responseBody` its raw body; `reason` is the Reason of the API (`DATA_QUALITY`, `UNKNOWN_MERGE_FIELDS`, `TOKEN_INVALID`...) or null. |
| `0` | Network error (DNS, timeout, connection refused): `isNetworkError` is true, `cause` holds the original error, `reason` is null. |
| `666` (`OxiMailingError.CODE_LIBRARY`) | Error detected by the library: `reason` is `ErrorReason.INVALID_ARGUMENT` (statistics without sending IDs nor dates, message with both recipients and a list, contact without address...) or `ErrorReason.INVALID_RESPONSE` (answer that is not valid JSON, empty answer to a sending). |

## Your account

```ts
import { UserFeature } from "@oxemis/oximailing";

const user = await client.userAPI.getUser();

console.log(`Company: ${user.companyName}`);
console.log(`Credits: ${user.credits}, valid until ${user.creditsValidBefore} (included)`);
console.log(`Subscription: ${user.subscription} emails per month, used this month: ${user.subscriptionUsedThisMonth}`);
console.log(`Daily limit: ${user.dailyLimit ?? "n/a"}`);

if (user.hasFeature(UserFeature.RECIPIENT_ATTACHMENTS)) {
  console.log("Recipients may carry their own attachments");
}
for (const account of user.trackingAccounts) {
  console.log(account.id, account.caption);
}
if (user.scheduledMaintenanceStart !== null) {
  console.log(`Maintenance planned on ${user.scheduledMaintenanceStart.toISOString()}`);
}
```

Calendar days (`creditsValidBefore`, `subscriptionValidFrom`, `subscriptionValidBefore`, `premiumValidBefore`) are
`"YYYY-MM-DD"` strings and are included: credits valid before `"2026-12-31"` can be used on December 31.

## Senders

To send from an address, it must be a **validated sender** of your account, or belong to an authenticated
domain. When you add a sender, a validation email is sent to it: the address stays pending until the link of
this email is clicked. Senders can also be managed on [this page](https://account.oxemis.com/oximailing?senders).

```ts
await client.sendersAPI.addSender("news@example.com", "en"); // "en" or "fr": language of the validation email

const senders = await client.sendersAPI.getSenders();
console.log(senders.validated); // ["support@example.com", ...]
console.log(senders.pending);   // ["news@example.com"]

await client.sendersAPI.deleteSender("news@example.com");
```

## Domains

Authenticate your domains (SPF, DKIM, DMARC) to improve your deliverability, and customize the tracking links
with your own domain.

```ts
import { Language } from "@oxemis/oximailing";

await client.domainsAPI.addDomain("example.com");

const domain = await client.domainsAPI.getDomain("example.com", Language.EN);
if (domain !== null) {
  console.log(`Guide: ${domain.documentation}`);
  console.log(`SPF: ${domain.spfValid ? "OK" : "KO"}, DKIM: ${domain.dkimValid ? "OK" : "KO"}, DMARC: ${domain.dmarcValid ? "OK" : "KO"}`);
  console.log(domain.authDetail); // records to create, expected values, last checks...
}

// After changing your DNS records
await client.domainsAPI.refreshDomain("example.com");

// Check the SPF records of your domains for OxiMailing
for (const check of await client.domainsAPI.checkSpf()) {
  console.log(`${check.domain}: ${check.result} - ${check.detail}`);
}

// Tracking links on stats.example.com: create a CNAME stats.example.com pointing to
// domain.authDetail.TRCK.TRCK_dns_redirectto. HTTPS is managed by OxiMailing.
await client.domainsAPI.setTrackingByDns("example.com", "stats");

// Or with redirection scripts uploaded on your website
await client.domainsAPI.setTrackingByFiles("example.com", {
  openPath: "/o.php",
  clickPath: "/c.php",
  unsubPath: "/d.php",
  https: true,
  subdomain: "www",
});

// Domains bought through OxiMailing
for (const reserved of await client.domainsAPI.getReservedDomains()) {
  console.log(`${reserved.domain} ready: ${reserved.ready ? "yes" : "no"}`);
}
```

## Sending emails

A `Message` holds the content, the recipients and the options of a sending; `client.sendAPI.send()` sends it.
Its properties can be given to the constructor or set afterwards; `add*()` methods can be chained.

```ts
import { Message } from "@oxemis/oximailing";

const message = new Message({
  sender: "support@example.com",
  senderName: "Your company",
  subject: "Your order",
  html: "<p>Thank you for your order.</p>",
  text: "Thank you for your order.", // optional: generated from the HTML when empty
})
  .addReplyTo("contact@example.com")
  .addRecipient("jane@example.com", "Jane Doe")
  .addCc("sales@example.com") // 3 CC and 3 BCC at most; they get a copy of EVERY email
  .addCustomHeader("X-Order-Id", "2026-001");

const sending = await client.sendAPI.send(message);

console.log(`Sending ID: ${sending.sendingId}`);
console.log(sending.okEmails);       // accepted
console.log(sending.filteredEmails); // blocked: bounce list, unsubscribe list or red lists
console.log(sending.invalidEmails);  // blocked: invalid address
```

When every recipient is blocked, nothing is sent: `sending.hasSendingId` is false and `sending.sendingId` is 0.

Each call to `send()` is followed by a short pause on the API side: put many recipients in one message (or use
`sendMultiple()`) rather than making one call per email.

### Personalized messages

Every `{{Key}}` of the subject and the content is replaced by the value of the recipient's metadata (keys are
compared without case):

```ts
import { Message, Recipient } from "@oxemis/oximailing";

const message = new Message({
  sender: "support@example.com",
  subject: "Hello {{FirstName}}!",
  html: "<p>Hi {{FirstName}}, your customer ID is {{CustomerId}}.</p>",
})
  .addRecipient(new Recipient("jane@example.com", {
    name: "Jane Doe",
    metaData: { FirstName: "Jane", CustomerId: 1 },
    token: "CUSTOMER-1", // your own reference, echoed back in the events
  }))
  .addRecipient(new Recipient("joe@example.com", { metaData: { FirstName: "Joe", CustomerId: 2 } }));

await client.sendAPI.send(message);
```

If a `{{field}}` is missing for some recipients, the sending is refused with `ErrorReason.UNKNOWN_MERGE_FIELDS`
(see [Error handling](#error-handling)); an empty value is allowed.

### Attachments and inline images

```ts
import { readFile } from "node:fs/promises"; // Node; Deno: Deno.readFile
import { Attachment, InlineAttachment } from "@oxemis/oximailing";

message
  .addAttachment(new Attachment(await readFile("terms.pdf"), "terms.pdf")) // sent to every recipient
  .addInlineAttachment(new InlineAttachment(await readFile("logo.png"), "logo.png", "image/png", "logo"));
message.html = '<p><img src="cid:logo"/></p><p>Hello!</p>';

// From a string, base64, or a File / Blob
message.addAttachment(new Attachment(csvText, "export.csv"));
message.addAttachment(Attachment.fromBase64(pdfBase64, "offer.pdf", "application/pdf"));
message.addAttachment(await Attachment.fromBlob(uploadedFile));
```

The MIME type is guessed from the extension of the file name when you don't give it.

### Attachments for one recipient

Each recipient can receive its own files (an invoice, a statement...), in one call for many recipients:

```ts
import { Attachment, Message, Recipient, UserFeature } from "@oxemis/oximailing";

if (!(await client.userAPI.getUser()).hasFeature(UserFeature.RECIPIENT_ATTACHMENTS)) {
  throw new Error("This version of the API doesn't support attachments per recipient.");
}

const message = new Message({
  sender: "billing@example.com",
  subject: "Your invoice {{InvoiceNumber}}",
  html: "<p>Please find your invoice attached.</p>",
});

for (const invoice of invoices) { // your data
  message.addRecipient(
    new Recipient(invoice.email, { metaData: { InvoiceNumber: invoice.number } })
      .addAttachment(new Attachment(invoice.pdf, `invoice-${invoice.number}.pdf`)),
  );
}

await client.sendAPI.send(message);
```

Each email (message + its recipient's attachments) must stay under the maximum size of a message.

### Special links: unsubscribe, tracking consent, links not tracked

In the HTML of the message:

| Code | Effect |
|---|---|
| `<a href="#UNSUB#">Unsubscribe</a>` | Unsubscribe link: the recipient is added to the unsubscribe list of the tracking account. |
| `<a href="#UNSUBALL#">Unsubscribe from everything</a>` | Global unsubscribe link: the recipient is added to the unsubscribe lists of all your tracking accounts. |
| `<a href="#TRCKCONSENT#">Manage my consent</a>` | Page where the recipient manages its consent to tracking (legal requirement in France since July 2026). |
| `<a href="https://www.example.com" data-notrack="1">` | This link is not tracked (kept as is; the attribute is removed). |

These links require tracking: the API enables it when they are present.

**Tracking consent.** Opens are only measured for recipients who consent to it (GDPR / French CNIL); clicks
are always recorded. Give the consent of each named recipient:

```ts
new Recipient("jane@example.com", { trackingConsent: true }); // or false; not set: tracked until September 30, 2026, declining after
```

When sending to a [contact list](#sending-to-a-contact-list), the consent is read from each contact
([how to set it](#tracking-consent-of-the-contacts)). By default,
`#TRCKCONSENT#` points to the consent page of the tracking server, and OxiMailing remembers the choice of each
recipient. To use your own page (OxiMailing then relies only on the consent you send):

```ts
message.trackingConsentCustomLink = "https://www.example.com/consent?email={{email}}";
```

### Options of a sending

```ts
message.trackEmails = true;                 // track opens, clicks, unsubscriptions and bounces
message.trackingAccountId = "ID_OF_ACCOUNT"; // tracking account (and its unsubscribe list); default account if empty
message.campaignName = "November newsletter";
message.newSending = true;                  // new sending ID even within one hour of a sending of the same campaign
message.allowDuplicates = false;

// Premium accounts only: send an individual service message (invoice, password reset...) to recipients of
// the unsubscribe list. Never for marketing messages. Bounces and red lists still apply.
message.useBlacklist = false;
```

By default, sendings of the same campaign made less than one hour apart share one sending ID: use a distinct
campaign name, or `newSending: true`, when you need one ID per call.

### Sending to a contact list

```ts
const message = new Message({
  sender: "news@example.com",
  subject: "Hello {{FirstName}}",
  html: '<p>Hi {{FirstName}}!</p> <a href="#UNSUB#">Unsubscribe</a>',
  trackEmails: true,
}).setList(45, "{{FirstName}} {{LastName}}"); // list ID, and template of the display name (optional)

await client.sendAPI.send(message);
```

A message is sent either to named recipients or to a list, never both (`OxiMailingError` 666 otherwise).

### Scheduling, checking the capacity, several sendings

```ts
import { CapacityReason } from "@oxemis/oximailing";

// Can I send 5000 emails tomorrow at 10:00 (Paris)? Nothing is sent nor consumed.
const date = new Date("2026-12-02T10:00:00+01:00");
const check = await client.sendAPI.checkCapacity(5000, date);
if (!check.canSend) {
  console.log(`Refused: ${check.reason}`); // CapacityReason.NOT_ENOUGH_CREDIT_DAY...
  console.log(`Remaining that day: ${check.details[0]?.dailyRemaining}`);
}

// Schedule (at least 5 minutes ahead)
message.scheduledDateTime = date;
await client.sendAPI.send(message);

for (const scheduled of await client.sendAPI.getScheduled()) {
  console.log(scheduled.sendingId, scheduled.scheduledDateTime?.toISOString());
}
await client.sendAPI.deleteScheduled(123456);

// Several planned sendings, checked one after another
await client.sendAPI.checkCapacities([{ nbMails: 600 }, { nbMails: 600, date }]);

// Several messages in one call: checked together, none is sent if one is refused
const results = await client.sendAPI.sendMultiple([message1, message2]);
```

`sendJson()` / `sendJsonMultiple()` send a body you built yourself (see the
[API reference](https://api.oximailing.com/doc/#/send/post_send)); `JSON.stringify(message)` gives the body built
by the library.

## Contact lists

```ts
import { ContactImportMode } from "@oxemis/oximailing";

const list = await client.listsAPI.createList("Newsletter", ["FirstName", "LastName"]);

const result = await client.listsAPI.addContacts(list.id, {
  "jane@example.com": { FirstName: "Jane", LastName: "Doe" },
  "joe@example.com": { FirstName: "Joe", LastName: "Smith" },
}, ContactImportMode.UPDATE); // IGNORE (default), INSERT or UPDATE
console.log(`${result.added} added, ${result.updated} updated`);
// Also accepted: ["jane@example.com", ...] or [{ email: "jane@example.com", FirstName: "Jane" }, ...]

for (const l of await client.listsAPI.getLists({ withCounts: false })) { // faster, without counting
  console.log(l.id, l.name);
}
const one = await client.listsAPI.getList(list.id, { withTypes: true }); // null if not found

// One page of contacts
const page = await client.listsAPI.getContacts(list.id, { limit: 100, offset: 0 });
console.log(`${page.total} contacts`);
for (const contact of page.contacts) console.log(contact["email"]);

// Or every contact, page by page
for await (const contact of client.listsAPI.iterateContacts(list.id)) {
  // ...
}

await client.listsAPI.deleteContacts(list.id, ["joe@example.com"]);
await client.listsAPI.renameList(list.id, "Newsletter 2027");
await client.listsAPI.deleteList(list.id);
```

### Tracking consent of the contacts

Set the consent to open tracking of contacts of a list, without changing their other fields (an address which is
not in the list yet is added to it):

```ts
const consents = await client.listsAPI.setTrackingConsent(list.id, {
  "jane@example.com": true,
  "joe@example.com": false,
});
console.log(`${consents.updated} updated, ${consents.consentKept} choices kept`);
```

When recipients made a different choice themselves (`#TRCKCONSENT#` link of your emails, subscription form),
their choice is kept. Pass `{ overwriteRecipientChoice: true }` as third argument to replace it,
only if they have since told you of a different choice.

## Unsubscribe lists and bounce list

Recipients of your **unsubscribe lists** (one per tracking account) and of your **bounce list** (invalid
addresses) are filtered out of your sendings. For historical reasons, the unsubscribe lists are handled by
`client.blacklistsAPI` (route `/blacklists`).

```ts
// Add or remove addresses (sent in the body of the request)
await client.blacklistsAPI.addEmails(["jane@example.com", "joe@example.com"]);
await client.blacklistsAPI.removeEmails("jane@example.com");
await client.blacklistsAPI.addEmails("old@example.com", "ID_OF_ACCOUNT"); // another tracking account
await client.bouncesAPI.addEmails(["old@example.com"]);

// Read with details (date and source of each unsubscription)
const page = await client.blacklistsAPI.getEntries({ limit: 5000, details: true });
for (const entry of page.entries) {
  console.log(entry.email, entry.source, entry.dateAdded?.toISOString());
}

// Bounce list with the type and the reason of each bounce
for await (const bounce of client.bouncesAPI.iterateEntries({ details: true })) {
  console.log(bounce.email, bounce.type, bounce.reason);
}
```

**Incremental synchronisation.** Store the sync version and the highest ID you received; next time, download
only what changed:

```ts
let page = await client.blacklistsAPI.getEntries({ lastId: myLastId, limit: 5000 });
if (page.syncVersion !== mySyncVersion) {
  // addresses were removed since your last synchronisation: download the whole list again
  page = await client.blacklistsAPI.getEntries({ limit: 5000 });
}
mySyncVersion = page.syncVersion;
myLastId = page.maxId ?? myLastId; // and continue with the next pages while they are full

// With several tracking accounts: the counters of all of them in one call
for (const info of await client.blacklistsAPI.getSyncInfo()) {
  console.log(info.id, "version", info.syncVersion, "last ID", info.lastId, info.hasError ? info.error : "");
}
```

## Spam complaints

```ts
for (const complaint of await client.complaintsAPI.getComplaints()) {
  console.log(`${complaint.email} via ${complaint.complaintOperator}`);
}
```

## Tracking: events, statistics, reports

Enable tracking on the message (`trackEmails: true`), then:

```ts
import { EventType } from "@oxemis/oximailing";

// Events of a sending (several types at once)
const events = await client.trackingAPI.getEvents({ type: [EventType.OPEN, EventType.CLICK], sendingId });
for (const event of events) {
  console.log(event.eventType, event.eventEmail, event.eventInfo["URL"] ?? "");
}

// Between two dates (no limit on the length; end excluded; start at most 3 years ago)
const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000);
await client.trackingAPI.getEvents({ type: EventType.UNSUB, start: thirtyDaysAgo, end: new Date() });

// Statistics summed over several sendings, or over a period
const stats = await client.trackingAPI.getStatistics({ sendingIds: [102639202, 102639203] });
console.log(`${stats?.nbOpeners} openers, ${stats?.nbClickers} clickers`);
await client.trackingAPI.getStatistics({ start: thirtyDaysAgo });

// One entry per sending
const bySending = await client.trackingAPI.getStatisticsBySending({ start: thirtyDaysAgo });
for (const s of bySending?.sendings ?? []) {
  console.log(s.sendingId, s.campaignName, `${s.nbOpeners}/${s.nbConsenting ?? s.nbRecipients}`);
}

// Report URLs (one per tracking campaign)
for (const report of await client.trackingAPI.getReports([102639202, 102639203], "en")) {
  console.log(report.url);
}
const url = await client.trackingAPI.getReportUrl(102639202, "fr");
```

Give either sending IDs or dates to the statistics, not both. The open rate is computed on the recipients who
consented to open tracking (`nbConsenting`, or `nbRecipients` when unknown); clicks and unsubscriptions on
`nbRecipients`.

## Tracking accounts

Each tracking account has its own unsubscribe list and records its own events. Most accounts have only one.

```ts
for (const account of await client.trackingAccountsAPI.getTrackingAccounts()) {
  console.log(account.id, account.caption);
}
await client.trackingAccountsAPI.renameTrackingAccount("ID_OF_ACCOUNT", "Brand A"); // 25 characters at most
```

Pass the ID as `trackingAccountId` to the methods of the other components, or to `Message.trackingAccountId`.

## Callbacks

OxiMailing can post the recorded events to a URL of yours. It must answer `OK` (HTTP 200) when called with
`test=1`, and when it receives the posted file `data.json` (same structure as the `data` part of the events).

```ts
await client.callbacksAPI.setCallback("https://www.example.com/oximailing-callback", { minIntervalSeconds: 300 });

const callback = await client.callbacksAPI.getCallback(); // null when none is set
console.log(callback?.url, "every", callback?.minIntervalSeconds, "s, last OK:", callback?.lastOk?.toISOString());

await client.callbacksAPI.deleteCallback();
```

The minimum interval is in **seconds**, as in the API (300 at least).

## History and delivery logs

```ts
import { HistorySource, HistoryType } from "@oxemis/oximailing";

// Sendings of your program in the last 30 days
const sendings = await client.historyAPI.getSendings({
  type: HistoryType.ALL,
  start: new Date(Date.now() - 30 * 86_400_000),
  end: new Date(),
  source: HistorySource.API,
});
for (const sending of sendings) {
  console.log(sending.sendingId, sending.startDate?.toISOString(), sending.subject);
}

// Technical answers of the server of a recipient (7 days at most; logs must be activated by the support)
for (const log of await client.historyAPI.getLogs("jane@example.com")) {
  console.log(log.date?.toISOString(), log.log);
}
```

## Tools

```ts
// SPF record of any domain
const spf = await client.toolsAPI.checkSpf("example.com");
console.log(`${spf.spf} => ${spf.result}`);

// Links of an HTML content
for (const link of await client.toolsAPI.checkLinks(html)) {
  if (!link.linkAccessible) console.log(`Broken link: ${link.link} (${link.status})`);
}
```

## Cloud

Store the images and documents of your messages on the OxiMailing cloud, and use their public URL.

```ts
import { readFile, writeFile } from "node:fs/promises";

const space = await client.cloudAPI.getSpace();
console.log(`${space.available} MB available`);

await client.cloudAPI.createFolder("newsletters", "/");
const file = await client.cloudAPI.uploadFile(await readFile("banner.png"), "banner.png", "/newsletters", { overwrite: true });
console.log(`Public URL: ${file.http}`);

for (const f of await client.cloudAPI.listFiles("/newsletters", { recursive: false })) {
  console.log(f.name, f.size, "bytes");
}

await writeFile("banner-copy.png", await client.cloudAPI.downloadFile("banner.png", "/newsletters")); // Uint8Array
await client.cloudAPI.renameFile("banner.png", "banner-2026.png", "/newsletters");
await client.cloudAPI.deleteFile("banner-2026.png", "/newsletters");
```

**Campaigns of the OxiMailing software.** The cloud also stores the campaigns of the OxiMailing software
(`.oximailing` files, `.emailing` for the former software), in their own folders:

```ts
for (const campaign of await client.cloudAPI.listCampaigns()) {
  console.log(`${campaign.path}/${campaign.name}`);
}
await client.cloudAPI.createCampaignFolder("Archive");
await client.cloudAPI.moveCampaign("offer.oximailing", "/Archive");
const content = await client.cloudAPI.downloadCampaign("offer.oximailing", "/Archive");
```

## Pagination

| Data | Page | Everything |
|---|---|---|
| Contacts of a list | `listsAPI.getContacts(listId, { limit, offset })` (`total`) | `for await (... of listsAPI.iterateContacts(listId))` |
| Unsubscribe list | `blacklistsAPI.getEntries({ lastId, limit })` (`maxId` = next `lastId`) | `for await (... of blacklistsAPI.iterateEntries())` |
| Bounce list | `bouncesAPI.getEntries({ lastId, limit })` | `for await (... of bouncesAPI.iterateEntries())` |

## Dates

- Instants are `Date` objects. Dates sent to the API are formatted in RFC 3339 with the offset of Paris (the time
  zone of the API), e.g. `2026-12-01T10:00:00+01:00`; give any `Date`, the conversion is done for you.
- Dates returned by the API without offset (`"2026-11-02 10:00:00"`) are read as Paris time.
- Calendar days (validity of credits and subscriptions, monthly periods of the capacity check) are `"YYYY-MM-DD"`
  strings, with no time zone.

## Links

- [OxiMailing API reference](https://api.oximailing.com/doc/)
- [FAQ](https://faq.oxemis.com/en/)
- [Your OxiMailing account](https://account.oxemis.com)

See [CHANGELOG.md](CHANGELOG.md) for the changes of each version.

## Contribute

Feel free to ask anything, and to contribute to this project: `npm install`, then `npm test` (unit tests, no
network, Node 22.18 or higher), `npm run check` (type checking) and `npm run build`. Need help? support@oxemis.com
