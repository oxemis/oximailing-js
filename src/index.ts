/**
 * Official client of the OxiMailing API (emailing, transactional emails, contact lists, tracking) for
 * Node.js, Deno, Bun and edge runtimes. Standard Web APIs only, no dependency.
 *
 * ```ts
 * import { Message, OxiMailingClient } from "@oxemis/oximailing";
 *
 * const client = new OxiMailingClient("API_LOGIN", "API_PASSWORD");
 * const sending = await client.sendAPI.send(
 *   new Message({ sender: "support@example.com", subject: "Hello!", html: "<p>Hi!</p>" })
 *     .addRecipient("jane@example.com"),
 * );
 * console.log(sending.sendingId);
 * ```
 *
 * @see https://api.oximailing.com/doc/
 * @module
 */

export { OxiMailingClient } from "./client.ts";
export type { ClientOptions, FetchLike } from "./internal/transport.ts";
export { ErrorReason, OxiMailingError } from "./errors.ts";
export type { OxiMailingErrorOptions } from "./errors.ts";
export { DEFAULT_BASE_URL, VERSION } from "./version.ts";

// Components
export { CallbacksAPI, Language, SendersAPI, TrackingAccountsAPI, UserAPI } from "./components/account.ts";
export type { SetCallbackOptions } from "./components/account.ts";
export { CloudAPI } from "./components/cloud.ts";
export type { ListingOptions, OverwriteOptions, UploadContent } from "./components/cloud.ts";
export type { EmailList, SendingIds } from "./components/component.ts";
export { DomainsAPI, TrackingMethod } from "./components/domains.ts";
export type { TrackingByFilesOptions } from "./components/domains.ts";
export { BlacklistsAPI, BouncesAPI, ComplaintsAPI } from "./components/exclusion.ts";
export type {
  BounceEntriesOptions,
  BounceIterateOptions,
  UnsubscribeEntriesOptions,
  UnsubscribeIterateOptions,
} from "./components/exclusion.ts";
export { HistoryAPI, ToolsAPI } from "./components/history.ts";
export type { HistoryOptions, LogsOptions } from "./components/history.ts";
export { ListsAPI } from "./components/lists.ts";
export type { ContactsInput, GetContactsOptions, GetListsOptions, SetTrackingConsentOptions } from "./components/lists.ts";
export { SendAPI } from "./components/send.ts";
export type { CapacityPlanning } from "./components/send.ts";
export { TrackingAPI } from "./components/tracking.ts";
export type { EventsOptions, StatisticsQuery } from "./components/tracking.ts";

// Objects
export { ApiObject } from "./objects/base.ts";
export { CloudFile, CloudFileType, CloudSpace } from "./objects/cloud.ts";
export { Domain, DomainSpfCheck, ReservedDomain } from "./objects/domains.ts";
export {
  BouncedEmail,
  BounceType,
  Complaint,
  ExclusionListPage,
  TrackingAccountSyncInfo,
  UnsubscribedEmail,
  UnsubscribeSource,
} from "./objects/exclusion.ts";
export {
  HistoryLog,
  HistorySending,
  HistorySendingSource,
  HistorySendingType,
  HistorySource,
  HistoryType,
} from "./objects/history.ts";
export {
  ContactDeleteResult,
  ContactImportMode,
  ContactImportResult,
  ContactList,
  ContactPage,
} from "./objects/lists.ts";
export type { Contact, FieldDefinition } from "./objects/lists.ts";
export { Attachment, InlineAttachment, Message, MessageFormat, Recipient } from "./objects/message.ts";
export type {
  AttachmentJson,
  BinaryContent,
  Header,
  MessageInit,
  MessageJson,
  RecipientInit,
  RecipientJson,
} from "./objects/message.ts";
export { CapacityCheck, CapacityCheckDetail, CapacityReason, ScheduledSending, Sending } from "./objects/sending.ts";
export type { SendingRecipient } from "./objects/sending.ts";
export { LinkCheck, SpfCheck } from "./objects/tools.ts";
export {
  Callback,
  Event,
  EventType,
  Report,
  SendingStatistics,
  Statistics,
  StatisticsBySending,
} from "./objects/tracking.ts";
export { SenderList, TrackingAccount, User, UserFeature } from "./objects/user.ts";
