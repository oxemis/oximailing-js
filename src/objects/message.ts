/**
 * Messages to send: content, recipients, attachments and options.
 *
 * @module
 */

import { OxiMailingError } from "../errors.ts";
import { formatDate } from "../internal/dates.ts";
import { type BinaryContent, fromBase64, guessMimeType, toBase64, toBytes } from "../internal/encoding.ts";

export type { BinaryContent };

/** Formats of a message. */
export const MessageFormat = {
  HTML: "html",
  TXT: "txt",
} as const;

/** One of the {@link MessageFormat} values. */
export type MessageFormat = (typeof MessageFormat)[keyof typeof MessageFormat];

/** A custom header added to a message ({@link Message.addCustomHeader}). */
export interface Header {
  /** Header name (usually starting with "X-"). */
  name: string;
  /** Header value. */
  value: string;
}

/** JSON representation of an attachment expected by the API. */
export interface AttachmentJson {
  ContentType: string;
  FileName: string;
  B64Content: string;
  CID?: string | undefined;
}

let cidCounter = 0;

/** A unique content ID (Web Crypto is not global on Node 18). */
function uniqueCid(): string {
  cidCounter = (cidCounter + 1) % 1_000_000;
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}${cidCounter.toString(36)}`;
}

/**
 * A file attached to a message ({@link Message.addAttachment}) or to one recipient only
 * ({@link Recipient.addAttachment}). It is sent base64-encoded: mind the maximum size of an email.
 *
 * ```ts
 * // Node: read a file of the disk
 * import { readFile } from "node:fs/promises";
 * new Attachment(await readFile("terms.pdf"), "terms.pdf");
 * // Deno: new Attachment(await Deno.readFile("terms.pdf"), "terms.pdf")
 * // A File / Blob (upload of a form, edge functions): await Attachment.fromBlob(file)
 * ```
 */
export class Attachment {
  /** Name of the file, as shown to the recipient. */
  readonly fileName: string;
  /** MIME type of the file. */
  readonly fileType: string;
  /** Raw content of the attachment (serialized base64-encoded by `toJSON()`). */
  readonly content: Uint8Array;
  /** Size of the content, in bytes. */
  readonly size: number;

  /**
   * @param content  Raw content: bytes (Uint8Array, Node Buffer, ArrayBuffer) or a string (encoded in UTF-8).
   * @param fileName Name shown to the recipient (e.g. "invoice-2026-001.pdf").
   * @param fileType MIME type (default: guessed from the extension of `fileName`, else "application/octet-stream").
   */
  constructor(content: BinaryContent, fileName: string, fileType?: string) {
    if (typeof fileName !== "string" || fileName.trim() === "") {
      throw OxiMailingError.library("The file name of an attachment is required.");
    }
    this.fileName = fileName;
    this.fileType = fileType !== undefined && fileType !== "" ? fileType : guessMimeType(fileName);
    this.content = toBytes(content);
    this.size = this.content.length;
  }

  /**
   * Builds an attachment from base64-encoded content.
   *
   * @param base64   Content, base64-encoded.
   * @param fileName Name shown to the recipient.
   * @param fileType MIME type (default: guessed from the extension).
   */
  static fromBase64(base64: string, fileName: string, fileType?: string): Attachment {
    return new Attachment(fromBase64(base64), fileName, fileType);
  }

  /**
   * Builds an attachment from a Blob or a File (an upload of a form, a fetched file...).
   *
   * @param blob     The content.
   * @param fileName Name shown to the recipient (default: name of the File).
   * @param fileType MIME type (default: type of the Blob, else guessed from the extension).
   */
  static async fromBlob(blob: Blob, fileName?: string, fileType?: string): Promise<Attachment> {
    const name = fileName ?? (blob as Blob & { name?: string }).name ?? "";
    return new Attachment(new Uint8Array(await blob.arrayBuffer()), name, fileType ?? (blob.type !== "" ? blob.type : undefined));
  }

  /** JSON representation expected by the API (content base64-encoded). */
  toJSON(): AttachmentJson {
    return { ContentType: this.fileType, FileName: this.fileName, B64Content: toBase64(this.content) };
  }
}

/**
 * An inline attachment: a file (usually an image) embedded in the HTML of the message and referenced by
 * its content ID: `<img src="cid:logo"/>`. The content ID must be unique within a message.
 */
export class InlineAttachment extends Attachment {
  /** Content ID, to use in the HTML as `src="cid:..."`. */
  readonly cid: string;

  /**
   * @param content  Raw content (bytes, or a string encoded in UTF-8).
   * @param fileName Name of the file (e.g. "logo.png").
   * @param fileType MIME type (default: guessed from the extension, e.g. "image/png").
   * @param cid      Content ID used in the HTML as "cid:..." (default: a unique ID, read it with `cid`).
   */
  constructor(content: BinaryContent, fileName: string, fileType?: string, cid?: string) {
    super(content, fileName, fileType);
    this.cid = cid !== undefined && cid !== "" ? cid : uniqueCid();
  }

  /** Builds an inline attachment from base64-encoded content. */
  static override fromBase64(base64: string, fileName: string, fileType?: string, cid?: string): InlineAttachment {
    return new InlineAttachment(fromBase64(base64), fileName, fileType, cid);
  }

  /** Builds an inline attachment from a Blob or a File. */
  static override async fromBlob(blob: Blob, fileName?: string, fileType?: string, cid?: string): Promise<InlineAttachment> {
    const name = fileName ?? (blob as Blob & { name?: string }).name ?? "";
    return new InlineAttachment(
      new Uint8Array(await blob.arrayBuffer()),
      name,
      fileType ?? (blob.type !== "" ? blob.type : undefined),
      cid,
    );
  }

  /** JSON representation expected by the API. */
  override toJSON(): AttachmentJson {
    return { ...super.toJSON(), CID: this.cid };
  }
}

/** Initial values of a {@link Recipient}. */
export interface RecipientInit {
  /** Display name ("To:" name shown before the address in the inbox). */
  name?: string | undefined;
  /** Personalization data: every `{{Key}}` of the subject and the message is replaced by its value. */
  metaData?: Record<string, unknown> | undefined;
  /** Your own identifier of the recipient, echoed back in the tracking events and in the result. */
  token?: string | undefined;
  /** Consent of the recipient to open tracking (see {@link Recipient.trackingConsent}). */
  trackingConsent?: boolean | null | undefined;
  /** Attachments sent to this recipient only. */
  attachments?: Attachment[] | undefined;
}

/** JSON representation of a recipient expected by the API. */
export interface RecipientJson {
  Email: string;
  Name?: string | undefined;
  MetaData?: Record<string, unknown> | undefined;
  Token?: string | undefined;
  Attachments?: AttachmentJson[] | undefined;
}

/** A named recipient of a message. Each recipient receives its own email. */
export class Recipient {
  /** Reserved MetaData key holding the consent to open tracking (case-sensitive). */
  static readonly TRACKING_CONSENT_KEY: "trackingConsent" = "trackingConsent";

  /** Email address of the recipient. */
  email: string;
  /** Display name ("To:" name shown before the address in the inbox; "" = none). */
  name: string;
  /**
   * Personalization data of the recipient: every `{{Key}}` of the subject and the message is replaced by
   * its value (keys are compared without case). Example: `{ CustomerName: "Jane" }`.
   */
  metaData: Record<string, unknown>;
  /**
   * Your own identifier of the recipient (external ID), echoed back in the tracking events and in the
   * result of the sending. Generated by the API when empty.
   */
  token: string;
  /**
   * Consent of the recipient to open tracking (GDPR / French CNIL), sent as the reserved
   * "trackingConsent" MetaData key. Only matters when tracking is enabled.
   *
   * - true: opens and clicks are tracked;
   * - false: opens are no longer measured, clicks still are;
   * - null (default): not sent. Recipients without consent value are tracked until September 30, 2026
   *   and treated as declining from that date on. A refusal made on the consent page of the tracking
   *   server (#TRCKCONSENT# link) always prevails.
   *
   * Overrides a "trackingConsent" key of `metaData`.
   */
  trackingConsent: boolean | null;
  /**
   * Attachments sent to this recipient only, in addition to the attachments of the message.
   * Check first that the API supports it: `(await client.userAPI.getUser()).hasFeature(UserFeature.RECIPIENT_ATTACHMENTS)`.
   */
  attachments: Attachment[];

  /**
   * @param email Email address of the recipient.
   * @param init  Name, metadata, token, tracking consent, attachments.
   */
  constructor(email: string, init: RecipientInit = {}) {
    this.email = email;
    this.name = init.name ?? "";
    this.metaData = { ...(init.metaData ?? {}) };
    this.token = init.token ?? "";
    this.trackingConsent = init.trackingConsent ?? null;
    this.attachments = [...(init.attachments ?? [])];
  }

  /**
   * Attaches a file to the email of this recipient only (an invoice, a statement...).
   * Each email (message + its recipient's attachments) must stay under the maximum size of a message.
   */
  addAttachment(attachment: Attachment): this {
    this.attachments.push(attachment);
    return this;
  }

  /** JSON representation expected by the API. */
  toJSON(): RecipientJson {
    const result: RecipientJson = { Email: this.email };
    if (this.name !== "") result.Name = this.name;
    const metaData: Record<string, unknown> = { ...this.metaData };
    if (this.trackingConsent !== null) metaData[Recipient.TRACKING_CONSENT_KEY] = this.trackingConsent;
    if (Object.keys(metaData).length > 0) result.MetaData = metaData;
    if (this.token !== "") result.Token = this.token;
    if (this.attachments.length > 0) result.Attachments = this.attachments.map((a) => a.toJSON());
    return result;
  }
}

/** Initial values of a {@link Message} (every property of the message). */
export interface MessageInit {
  sender?: string | undefined;
  senderName?: string | undefined;
  subject?: string | undefined;
  html?: string | undefined;
  text?: string | undefined;
  format?: MessageFormat | undefined;
  recipients?: Recipient[] | undefined;
  cc?: string[] | undefined;
  bcc?: string[] | undefined;
  replyTo?: string[] | undefined;
  attachments?: Attachment[] | undefined;
  inlineAttachments?: InlineAttachment[] | undefined;
  customHeaders?: Header[] | undefined;
  campaignName?: string | undefined;
  scheduledDateTime?: Date | null | undefined;
  trackEmails?: boolean | undefined;
  trackingAccountId?: string | undefined;
  allowDuplicates?: boolean | undefined;
  newSending?: boolean | undefined;
  useBlacklist?: boolean | null | undefined;
  trackingConsentCustomLink?: string | undefined;
  listId?: number | null | undefined;
  listNameTemplate?: string | undefined;
}

/** JSON body of POST /send for one sending. */
export interface MessageJson {
  Options: Record<string, unknown>;
  Message: Record<string, unknown>;
  Recipients?: RecipientJson[] | undefined;
  List?: { ListId: number; Name?: string };
}

/**
 * A message to send with {@link SendAPI.send}, with its recipients and its options.
 *
 * Recipients are either named recipients ({@link Message.addRecipient}) or a contact list managed in
 * OxiMailing ({@link Message.setList}), never both.
 *
 * Special links and attributes of the HTML:
 * - `href="#UNSUB#"`: unsubscribe link (the recipient is added to the unsubscribe list of the tracking
 *   account); `href="#UNSUBALL#"`: unsubscribe from all your tracking accounts;
 * - `href="#TRCKCONSENT#"`: link to the page where the recipient manages its consent to tracking (legal
 *   requirement in France since July 2026, see `trackingConsentCustomLink`);
 * - `data-notrack="1"` on a link: the link is not tracked (kept as is, the attribute is removed).
 * These links require tracking: the API enables it when they are present.
 *
 * `JSON.stringify(message)` gives the body of POST /send.
 *
 * @see https://api.oximailing.com/doc/#/send/post_send
 */
export class Message {
  /**
   * Sender email address. It must be a validated sender of your account (see {@link SendersAPI}) or
   * belong to an authenticated domain, otherwise the sending is refused.
   */
  sender: string;
  /** Sender name, displayed before the sender address ("" = none). */
  senderName: string;
  /** Subject of the message (`{{Key}}` merge fields are allowed). */
  subject: string;
  /**
   * HTML content of the message. See the class description for the special links (#UNSUB#, #UNSUBALL#,
   * #TRCKCONSENT#) and the data-notrack attribute.
   */
  html: string;
  /**
   * Text content: used when the format is "txt", and as the alternative part of an HTML message. If you
   * send HTML without text, the text part is generated from the HTML (better deliverability).
   */
  text: string;
  /** Format of the message: {@link MessageFormat.HTML} (default) or {@link MessageFormat.TXT}. */
  format: MessageFormat;
  /** Named recipients. */
  recipients: Recipient[];
  /** CC addresses (3 at most). Each CC receives a copy of every email of the sending. */
  cc: string[];
  /** BCC addresses (3 at most). Each BCC receives a copy of every email of the sending. */
  bcc: string[];
  /** Reply-To addresses (an address on the domain of the sender is recommended). */
  replyTo: string[];
  /** Attachments sent to every recipient (see also {@link Recipient.attachments}). */
  attachments: Attachment[];
  /** Files embedded in the HTML (`src="cid:..."`). */
  inlineAttachments: InlineAttachment[];
  /**
   * Custom headers. When tracking is enabled, the API adds the List-Unsubscribe and
   * List-Unsubscribe-Post (one-click unsubscribe) headers; if you add your own List-Unsubscribe header,
   * none of them is added and the one-click POST is up to you.
   */
  customHeaders: Header[];
  /**
   * Campaign name, to group your sendings: sendings of the same campaign made less than one hour apart
   * share one sending ID (see `newSending`) and one tracking report.
   */
  campaignName: string;
  /** Date and time of the sending, at least 5 minutes in the future (null = send now). */
  scheduledDateTime: Date | null;
  /**
   * Tracks opens, clicks, unsubscriptions and bounces (see {@link TrackingAPI}).
   * Open tracking also depends on the consent of each recipient ({@link Recipient.trackingConsent}).
   */
  trackEmails: boolean;
  /**
   * Tracking account (its ID, see {@link TrackingAccountsAPI}) used to track the emails and whose
   * unsubscribe list filters the recipients. "" (default): the default account.
   */
  trackingAccountId: string;
  /** True to allow duplicates (by default, an address appearing twice receives one email). */
  allowDuplicates: boolean;
  /**
   * Forces a new sending ID for this call while keeping the same campaign name: this is how a campaign is
   * split into several sendings that all report under one tracking campaign. By default (false), two
   * sendings with the same campaign name made less than one hour apart are merged under one sending ID.
   */
  newSending: boolean;
  /**
   * false to send to recipients of your unsubscribe list: for individual service messages only
   * (invoices, registration confirmations, password resets), never for marketing messages. Bounces, red
   * lists and the other filters still apply. Reserved to premium accounts (dedicated IP address): other
   * accounts get an HTTP 403. null (default): the option is not sent and the unsubscribe list applies.
   */
  useBlacklist: boolean | null;
  /**
   * URL of your own page where recipients manage their consent to tracking, used for the #TRCKCONSENT#
   * link. It may contain merge fields, e.g. "https://www.example.com/consent?email={{email}}". When set,
   * OxiMailing relies only on the consent you send ({@link Recipient.trackingConsent}). When empty
   * (default), the built-in page of the tracking server is used and OxiMailing remembers the choice of each
   * recipient for your next sendings.
   */
  trackingConsentCustomLink: string;
  /** ID of the contact list the message is sent to (null when sent to named recipients). See {@link Message.setList}. */
  listId: number | null;
  /** Template of the display name of the contacts of the list ("" = address only). */
  listNameTemplate: string;

  /** @param init Initial values of the properties. */
  constructor(init: MessageInit = {}) {
    this.sender = init.sender ?? "";
    this.senderName = init.senderName ?? "";
    this.subject = init.subject ?? "";
    this.html = init.html ?? "";
    this.text = init.text ?? "";
    this.format = init.format ?? MessageFormat.HTML;
    this.recipients = [...(init.recipients ?? [])];
    this.cc = [...(init.cc ?? [])];
    this.bcc = [...(init.bcc ?? [])];
    this.replyTo = [...(init.replyTo ?? [])];
    this.attachments = [...(init.attachments ?? [])];
    this.inlineAttachments = [...(init.inlineAttachments ?? [])];
    this.customHeaders = [...(init.customHeaders ?? [])];
    this.campaignName = init.campaignName ?? "";
    this.scheduledDateTime = init.scheduledDateTime ?? null;
    this.trackEmails = init.trackEmails ?? false;
    this.trackingAccountId = init.trackingAccountId ?? "";
    this.allowDuplicates = init.allowDuplicates ?? false;
    this.newSending = init.newSending ?? false;
    this.useBlacklist = init.useBlacklist ?? null;
    this.trackingConsentCustomLink = init.trackingConsentCustomLink ?? "";
    this.listId = init.listId ?? null;
    this.listNameTemplate = init.listNameTemplate ?? "";
  }

  /**
   * Adds a recipient: a {@link Recipient}, or an address with an optional display name.
   * Each recipient receives its own email.
   */
  addRecipient(recipient: Recipient | string, name?: string): this {
    this.recipients.push(typeof recipient === "string" ? new Recipient(recipient, { name: name ?? "" }) : recipient);
    return this;
  }

  /** Adds a CC address (3 at most). It receives a copy of every email of the sending. */
  addCc(email: string): this {
    this.cc.push(email);
    return this;
  }

  /** Adds a BCC address (3 at most). It receives a copy of every email of the sending. */
  addBcc(email: string): this {
    this.bcc.push(email);
    return this;
  }

  /** Adds a Reply-To address. */
  addReplyTo(email: string): this {
    this.replyTo.push(email);
    return this;
  }

  /** Attaches a file to the message (sent to every recipient). */
  addAttachment(attachment: Attachment): this {
    this.attachments.push(attachment);
    return this;
  }

  /** Embeds a file (usually an image) in the message, to reference it in the HTML with `src="cid:..."`. */
  addInlineAttachment(attachment: InlineAttachment): this {
    this.inlineAttachments.push(attachment);
    return this;
  }

  /** Adds a custom header (see `customHeaders`). */
  addCustomHeader(name: string, value: string): this {
    this.customHeaders.push({ name, value });
    return this;
  }

  /**
   * Sends the message to a contact list managed in OxiMailing (see {@link ListsAPI}) instead of named
   * recipients. A message has either named recipients or a list: never both. The tracking consent of
   * each contact is read from the list ("trackingConsent" field).
   *
   * @param listId       ID of the list (null to go back to named recipients).
   * @param nameTemplate Template of the display name of each contact, built from the fields of the list,
   *                     e.g. "{{FirstName}} {{LastName}}". "" (default): the address only.
   */
  setList(listId: number | null, nameTemplate = ""): this {
    this.listId = listId;
    this.listNameTemplate = nameTemplate;
    return this;
  }

  /**
   * JSON representation of the sending expected by POST /send.
   *
   * @throws {OxiMailingError} when the message has both named recipients and a list, or an invalid format
   */
  toJSON(): MessageJson {
    if (this.format !== MessageFormat.HTML && this.format !== MessageFormat.TXT) {
      throw OxiMailingError.library(`Invalid format '${String(this.format)}' (expected "html" or "txt").`);
    }

    const options: Record<string, unknown> = {};
    if (this.trackingAccountId !== "") options["TrackingAccountId"] = this.trackingAccountId;
    if (this.campaignName !== "") options["CampaignName"] = this.campaignName;
    options["TrackEmails"] = this.trackEmails;
    options["AllowDuplicates"] = this.allowDuplicates;
    if (this.newSending) options["NewSending"] = true;
    if (this.useBlacklist !== null) options["UseBlacklist"] = this.useBlacklist;
    if (this.trackingConsentCustomLink !== "") options["TrackingConsentCustomLink"] = this.trackingConsentCustomLink;
    if (this.scheduledDateTime !== null) options["ScheduledDateTime"] = formatDate(this.scheduledDateTime);
    if (this.cc.length > 0) options["CC"] = this.cc.join(";");
    if (this.bcc.length > 0) options["BCC"] = this.bcc.join(";");

    const message: Record<string, unknown> = {
      From: this.sender,
      Format: this.format,
      HTML: this.html,
      Text: this.text,
      Subject: this.subject,
    };
    if (this.senderName !== "") message["FromName"] = this.senderName;
    if (this.replyTo.length > 0) message["ReplyTo"] = this.replyTo.join(";");
    if (this.customHeaders.length > 0) {
      message["Headers"] = this.customHeaders.map((h) => ({ Name: h.name, Value: h.value }));
    }
    if (this.attachments.length > 0) message["Attachments"] = this.attachments.map((a) => a.toJSON());
    if (this.inlineAttachments.length > 0) message["InlineAttachments"] = this.inlineAttachments.map((a) => a.toJSON());

    const json: MessageJson = { Options: options, Message: message };
    if (this.listId !== null) {
      if (this.recipients.length > 0) {
        throw OxiMailingError.library("A message is sent either to named recipients or to a list, not both.");
      }
      json.List = this.listNameTemplate !== "" ? { ListId: this.listId, Name: this.listNameTemplate } : { ListId: this.listId };
    } else {
      json.Recipients = this.recipients.map((r) => r.toJSON());
    }
    return json;
  }
}
