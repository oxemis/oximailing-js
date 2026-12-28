# Changelog

All notable changes to this library are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-12-28

### Added

- `listsAPI.setTrackingConsent()`: sets the consent to open tracking of contacts of a list. The choice made by the
  recipients themselves is kept, unless you ask to overwrite it.
- `ContactImportResult.consentKept`: number of contacts whose consent was not applied for this reason.

## [1.0.0] - 2026-11-29

### Added

- First release of the TypeScript / JavaScript client of the OxiMailing API (version 1.0.0), published on npm
  and JSR as `@oxemis/oximailing`. Same features as `oxemis/oximailing` 1.2.0 for PHP.
- Runs on Node.js 18+, Deno, Bun and serverless runtimes (Supabase Edge Functions, Vercel, Cloudflare Workers):
  standard Web APIs only, no dependency. ESM build with TypeScript declarations; the TypeScript source runs as is
  on Deno and Node 22.18+.
- `OxiMailingClient` with one component per domain of the API: `userAPI`, `sendersAPI`, `domainsAPI`, `sendAPI`,
  `listsAPI`, `blacklistsAPI` (unsubscribe lists), `bouncesAPI`, `complaintsAPI`, `trackingAPI`,
  `trackingAccountsAPI`, `historyAPI`, `callbacksAPI`, `cloudAPI`, `toolsAPI`.
- Every documented route: account, senders, domains (authentication, tracking links by DNS or files, SPF checks,
  reserved domains), sending (send, several sendings in one call, capacity check, scheduled sendings), contact
  lists and contacts (`x-contacts-*` counters, async iteration), unsubscribe and bounce lists (details, sync
  counters, cursor pagination, async iteration), complaints, events, statistics (summed or per sending), reports,
  tracking accounts, history and delivery logs, callbacks, cloud (files, folders, campaigns of the OxiMailing
  software: binary downloads, multipart uploads), SPF and links checkers.
- `Message`, `Recipient`, `Attachment`, `InlineAttachment`: personalization, attachments for one recipient,
  tracking consent, sending to a contact list, all the options of POST /send. Attachments from bytes, strings,
  base64 or `Blob` / `File`.
- Typed response objects with `readonly` properties, serializable with `JSON.stringify()`; mapping without case
  of the keys, tolerant of missing or null fields; `getRawData()` keeps the answer of the API.
- `OxiMailingError` with `code`, `httpStatus`, `reason`, `details`, `responseBody`, `isNetworkError` and `cause`;
  network errors (code 0) and errors detected by the library (code 666, reason `INVALID_ARGUMENT` or
  `INVALID_RESPONSE`) use it too. `reason` is otherwise the Reason given by the API, or null.
- User-Agent `oximailing-js/1.0.0 (<runtime>)`, the runtime being `navigator.userAgent` when available
  (`Node.js/22`, `Deno/2.9.8`...), `JavaScript` otherwise, followed by the optional suffix.
- Client options: `baseUrl`, `timeout` (milliseconds), `maxRetries` on HTTP 429 (honouring `Retry-After`),
  `userAgent` suffix, `fetch`.
- Dates sent in RFC 3339 with the offset of Paris; dates without offset read as Paris time; calendar days as
  `"YYYY-MM-DD"` strings.
