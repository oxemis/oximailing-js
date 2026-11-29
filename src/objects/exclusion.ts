/**
 * Exclusion lists (unsubscribe lists, bounce list) and spam complaints.
 *
 * @module
 */

import { Data } from "../internal/data.ts";
import { ApiObject } from "./base.ts";

/** How a recipient unsubscribed ({@link UnsubscribedEmail.source}). */
export const UnsubscribeSource = {
  /** Unsubscribe link of a message (#UNSUB#). */
  LINK: "link",
  /** Global unsubscribe link (#UNSUBALL#). */
  GLOBAL_LINK: "global_link",
  /** Spam complaint. */
  SPAM_COMPLAINT: "spam_complaint",
  /** Added manually (application or API). */
  MANUAL: "manual",
  /** List-Unsubscribe header (unsubscribe button of the mailbox). */
  LIST_UNSUBSCRIBE: "list_unsubscribe",
} as const;

/** One of the {@link UnsubscribeSource} values. */
export type UnsubscribeSource = (typeof UnsubscribeSource)[keyof typeof UnsubscribeSource];

/** Kinds of bounces ({@link BouncedEmail.type}). */
export const BounceType = {
  /** Added manually (application or API). */
  MANUAL: "manual",
  /** Permanent error (hard bounce). */
  HARD: "hard",
  /** Repeated temporary errors (soft bounces) turned permanent. */
  SOFT_TO_HARD: "soft_to_hard",
} as const;

/** One of the {@link BounceType} values. */
export type BounceType = (typeof BounceType)[keyof typeof BounceType];

/** An address of an unsubscribe list. */
export class UnsubscribedEmail extends ApiObject {
  /** ID of the entry (ascending: use it to paginate). */
  readonly id: number;
  /** Address of the recipient. */
  readonly email: string;
  /** Date of the unsubscription (details only; null if not requested or unknown). */
  readonly dateAdded: Date | null;
  /** How the recipient unsubscribed: one of the {@link UnsubscribeSource} values (details only; null if not requested or unknown). */
  readonly source: string | null;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.id = data.int("Id");
    this.email = data.string("Email");
    this.dateAdded = data.instant("DateAdded");
    this.source = data.nullableString("Source");
  }
}

/** An address of the bounce list. */
export class BouncedEmail extends ApiObject {
  /** ID of the entry (ascending: use it to paginate). */
  readonly id: number;
  /** Invalid address. */
  readonly email: string;
  /** Date of the bounce (details only; null if not requested or unknown). */
  readonly dateAdded: Date | null;
  /** Kind of bounce: one of the {@link BounceType} values (details only; null if not requested or unknown). */
  readonly type: string | null;
  /** Reason of the bounce, as detected in the error message (details only; null if not requested or unknown). */
  readonly reason: string | null;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.id = data.int("Id");
    this.email = data.string("Email");
    this.dateAdded = data.instant("DateAdded");
    this.type = data.nullableString("Type");
    this.reason = data.nullableString("Reason");
  }
}

/**
 * One page of an exclusion list (unsubscribe list or bounce list) with its synchronisation counters.
 *
 * Incremental synchronisation: store `syncVersion` and the highest ID you received. Next time, if the
 * sync version is unchanged, ask only for the entries after your highest ID; if it changed (addresses
 * were removed), download the whole list again.
 */
export class ExclusionListPage<T extends UnsubscribedEmail | BouncedEmail> {
  /** Entries of the page. */
  readonly entries: T[];
  /** Sync version of the list ("x-oximailing-cs"): it changes each time an address is removed. */
  readonly syncVersion: string | null;
  /** Highest ID of the whole list on the server ("x-oximailing-lastid"). */
  readonly lastId: number | null;
  /**
   * Only when details were requested: true when every entry carries its details, false when some could
   * not be retrieved yet (their detail fields are null). Null otherwise.
   */
  readonly detailsComplete: boolean | null;
  /** Addresses of the page. */
  readonly emails: string[];
  /** Highest ID of this page, to pass as `lastId` to get the next page (null if the page is empty). */
  readonly maxId: number | null;
  /** Number of entries of the page. */
  readonly count: number;

  constructor(entries: T[], syncVersion: string | null, lastId: number | null, detailsComplete: boolean | null) {
    this.entries = entries;
    this.syncVersion = syncVersion;
    this.lastId = lastId;
    this.detailsComplete = detailsComplete;
    this.emails = entries.map((e) => e.email);
    let max: number | null = null;
    for (const entry of entries) max = Math.max(max ?? 0, entry.id);
    this.maxId = max;
    this.count = entries.length;
  }
}

/**
 * Synchronisation counters of the unsubscribe list of one tracking account
 * ({@link BlacklistsAPI.getSyncInfo}).
 */
export class TrackingAccountSyncInfo extends ApiObject {
  /** ID of the tracking account. */
  readonly id: string;
  /** Internal caption of the tracking account. */
  readonly caption: string;
  /** Sync version of the list ("Cs"): it changes each time an address is removed. Null if unknown yet. */
  readonly syncVersion: string | null;
  /** Highest ID of the list. */
  readonly lastId: number;
  /** Error message when the list of this account could not be refreshed (retry later), null otherwise. */
  readonly error: string | null;
  /** True when the list of this account could not be refreshed. */
  readonly hasError: boolean;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.id = data.string("Id");
    this.caption = data.string("Caption");
    this.syncVersion = data.nullableString("Cs");
    this.lastId = data.int("LastId");
    this.error = data.nullableString("Error");
    this.hasError = this.error !== null && this.error !== "";
  }
}

/**
 * A spam complaint: a recipient clicked "report spam" on one of your emails. The address is then blocked
 * for any new sending (only the support can remove it).
 *
 * @see https://api.oximailing.com/doc/#/complaints/get_complaints
 */
export class Complaint extends ApiObject {
  /** ID of the sending. */
  readonly sendingId: number;
  /** Email of the recipient. */
  readonly email: string;
  /** Sender name. */
  readonly fromName: string;
  /** Sender email. */
  readonly fromMail: string;
  /** Subject of the message reported as spam. */
  readonly subject: string;
  /** Date and time of the original message (null if unknown). */
  readonly messageDate: Date | null;
  /** Date and time of the complaint (null if unknown). */
  readonly complaintDate: Date | null;
  /** Email operator who transmitted the spam complaint (e.g. "Orange"). */
  readonly complaintOperator: string;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.sendingId = data.int("SendingId");
    this.email = data.string("Email");
    this.fromName = data.string("FromName");
    this.fromMail = data.string("FromMail");
    this.subject = data.string("Subject");
    this.messageDate = data.instant("MessageDate");
    this.complaintDate = data.instant("ComplaintDate");
    this.complaintOperator = data.string("ComplaintOperator");
  }
}
