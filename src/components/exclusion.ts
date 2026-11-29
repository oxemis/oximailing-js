/**
 * Exclusion lists: unsubscribe lists, bounce list, spam complaints.
 *
 * @module
 */

import { Data } from "../internal/data.ts";
import { BouncedEmail, Complaint, ExclusionListPage, TrackingAccountSyncInfo, UnsubscribedEmail } from "../objects/exclusion.ts";
import { Component, type EmailList, emailList, trackingAccount } from "./component.ts";

/** Options of {@link BlacklistsAPI.getEntries}. */
export interface UnsubscribeEntriesOptions {
  /** Only the entries after this ID (absent or -1: from the beginning). */
  lastId?: number | undefined;
  /** Maximum number of entries (absent: no limit, everything after `lastId` in one answer). */
  limit?: number | undefined;
  /** Also get the date and the source of each unsubscription. */
  details?: boolean | undefined;
  /** Tracking account ("" or absent = default account). */
  trackingAccountId?: string | undefined;
}

/** Options of {@link BlacklistsAPI.iterateEntries}. */
export interface UnsubscribeIterateOptions {
  /** Start after this ID (absent or -1: from the beginning). */
  lastId?: number | undefined;
  /** Entries per call (default 5000). */
  pageSize?: number | undefined;
  /** Also get the date and the source of each unsubscription. */
  details?: boolean | undefined;
  /** Tracking account ("" or absent = default account). */
  trackingAccountId?: string | undefined;
}

/** Options of {@link BouncesAPI.getEntries}. */
export interface BounceEntriesOptions {
  /** Only the entries after this ID (absent or -1: from the beginning). */
  lastId?: number | undefined;
  /** Maximum number of entries (absent: no limit). */
  limit?: number | undefined;
  /** Also get the date, the type and the reason of each bounce. */
  details?: boolean | undefined;
  /**
   * Bypass the cache of the API (data may otherwise be a few minutes old). Expensive: only for refreshes
   * asked by a user, and only on the first page.
   */
  force?: boolean | undefined;
}

/** Options of {@link BouncesAPI.iterateEntries}. */
export interface BounceIterateOptions {
  /** Start after this ID (absent or -1: from the beginning). */
  lastId?: number | undefined;
  /** Entries per call (default 5000). */
  pageSize?: number | undefined;
  /** Also get the date, the type and the reason of each bounce. */
  details?: boolean | undefined;
}

function page<T extends UnsubscribedEmail | BouncedEmail>(json: unknown, build: (raw: Record<string, unknown>) => T): ExclusionListPage<T> {
  const data = Data.of(json);
  const query = data.data("query");
  return new ExclusionListPage(
    data.dataList("data").map((item) => build(item.toObject())),
    query.nullableString("x-oximailing-cs"),
    query.nullableInt("x-oximailing-lastid"),
    query.has("x-oximailing-details") ? query.bool("x-oximailing-details") : null,
  );
}

function lastIdParam(lastId: number | undefined): number | undefined {
  return lastId !== undefined && lastId >= 0 ? lastId : undefined;
}

async function* iterate<T extends UnsubscribedEmail | BouncedEmail>(
  fetchPage: (lastId: number, limit: number) => Promise<ExclusionListPage<T>>,
  startLastId: number,
  pageSize: number,
): AsyncGenerator<T, void, undefined> {
  const size = Math.max(1, Math.trunc(pageSize));
  let lastId = startLastId;
  while (true) {
    const current = await fetchPage(lastId, size);
    yield* current.entries;
    const max = current.maxId;
    if (max === null || current.count < size || max <= lastId) return;
    lastId = max;
  }
}

/**
 * Unsubscribe lists: the addresses of the recipients who unsubscribed. Each tracking account has its own
 * unsubscribe list; when `trackingAccountId` is "" or absent, the default tracking account is used (see
 * {@link TrackingAccountsAPI}). Recipients of the unsubscribe list are filtered out of your sendings.
 *
 * The historical name of the route is /blacklists.
 *
 * @see https://api.oximailing.com/doc/#/blacklists
 */
export class BlacklistsAPI extends Component {
  /**
   * Gets one page of an unsubscribe list, with its synchronisation counters.
   *
   * Pagination: with a `limit`, entries are returned by ascending ID; pass the highest ID received
   * ({@link ExclusionListPage.maxId}) as `lastId` of the next call, until a page is empty or shorter than
   * `limit` (or use {@link BlacklistsAPI.iterateEntries}). Without `limit`, everything after `lastId` is
   * returned in one answer.
   *
   * @param options Cursor, limit, details, tracking account.
   * @returns The page (empty when there is nothing to return).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/blacklists/get_blacklists
   */
  async getEntries(options: UnsubscribeEntriesOptions = {}): Promise<ExclusionListPage<UnsubscribedEmail>> {
    const json = await this.http.json("GET", "/blacklists", {
      query: {
        lastid: lastIdParam(options.lastId),
        limit: options.limit,
        details: options.details === true ? 1 : undefined,
        trackingaccountid: trackingAccount(options.trackingAccountId),
      },
    });
    return page(json, (raw) => new UnsubscribedEmail(raw));
  }

  /**
   * Iterates over every entry of an unsubscribe list, page by page.
   *
   * ```ts
   * for await (const entry of client.blacklistsAPI.iterateEntries({ details: true })) { ... }
   * ```
   *
   * @param options Start, page size, details, tracking account.
   * @throws {OxiMailingError}
   */
  iterateEntries(options: UnsubscribeIterateOptions = {}): AsyncGenerator<UnsubscribedEmail, void, undefined> {
    return iterate(
      (lastId, limit) => this.getEntries({ ...options, lastId, limit }),
      options.lastId ?? -1,
      options.pageSize ?? 5000,
    );
  }

  /**
   * Gets the synchronisation counters of the unsubscribe lists of every tracking account in one call,
   * without any address: compare them with yours to download only the lists that changed.
   *
   * @param options `force`: bypass the cache of the API and query the source now. Expensive: keep it for
   *                refreshes asked by a user, not for scheduled synchronisations.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/blacklists/get_blacklists
   */
  async getSyncInfo(options: { force?: boolean | undefined } = {}): Promise<TrackingAccountSyncInfo[]> {
    const json = await this.http.json("GET", "/blacklists", { query: { info: 1, force: options.force === true ? 1 : undefined } });
    return Data.of(json)
      .dataList("Accounts")
      .map((d) => new TrackingAccountSyncInfo(d.toObject()));
  }

  /**
   * Adds addresses to an unsubscribe list (sent in the body of the request, not in the URL).
   *
   * @param emails            Addresses (array, or string separated by ";").
   * @param trackingAccountId Tracking account ("" or absent = default account).
   * @throws {OxiMailingError} 400 "Invalid e-mail list." when no address is valid
   * @see https://api.oximailing.com/doc/#/blacklists/post_blacklists
   */
  async addEmails(emails: EmailList, trackingAccountId = ""): Promise<void> {
    await this.http.json("POST", "/blacklists", {
      query: { trackingaccountid: trackingAccount(trackingAccountId) },
      json: { Emails: emailList(emails) },
    });
  }

  /**
   * Removes addresses from an unsubscribe list: these recipients can receive your emails again.
   *
   * @param emails            Addresses (array, or string separated by ";").
   * @param trackingAccountId Tracking account ("" or absent = default account).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/blacklists/delete_blacklists
   */
  async removeEmails(emails: EmailList, trackingAccountId = ""): Promise<void> {
    await this.http.json("DELETE", "/blacklists", {
      query: { trackingaccountid: trackingAccount(trackingAccountId) },
      json: { Emails: emailList(emails) },
    });
  }
}

/**
 * Bounce list: invalid addresses (permanent errors) of your account. They are filtered out of your
 * sendings.
 *
 * @see https://api.oximailing.com/doc/#/bounces
 */
export class BouncesAPI extends Component {
  /**
   * Gets one page of the bounce list, with its synchronisation counters.
   *
   * Pagination: with a `limit`, entries are returned by ascending ID; pass the highest ID received
   * ({@link ExclusionListPage.maxId}) as `lastId` of the next call, until a page is empty or shorter than
   * `limit` (or use {@link BouncesAPI.iterateEntries}).
   *
   * @param options Cursor, limit, details, force.
   * @returns The page (empty when there is nothing to return).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/bounces/get_bounces
   */
  async getEntries(options: BounceEntriesOptions = {}): Promise<ExclusionListPage<BouncedEmail>> {
    const json = await this.http.json("GET", "/bounces", {
      query: {
        lastid: lastIdParam(options.lastId),
        limit: options.limit,
        details: options.details === true ? 1 : undefined,
        force: options.force === true ? 1 : undefined,
      },
    });
    return page(json, (raw) => new BouncedEmail(raw));
  }

  /**
   * Iterates over every entry of the bounce list, page by page.
   *
   * @param options Start, page size, details.
   * @throws {OxiMailingError}
   */
  iterateEntries(options: BounceIterateOptions = {}): AsyncGenerator<BouncedEmail, void, undefined> {
    return iterate(
      (lastId, limit) => this.getEntries({ lastId, limit, details: options.details ?? false }),
      options.lastId ?? -1,
      options.pageSize ?? 5000,
    );
  }

  /**
   * Adds addresses to the bounce list (sent in the body of the request, not in the URL).
   *
   * @param emails Addresses (array, or string separated by ";").
   * @throws {OxiMailingError} 400 "Invalid e-mail list." when no address is valid
   * @see https://api.oximailing.com/doc/#/bounces/post_bounces
   */
  async addEmails(emails: EmailList): Promise<void> {
    await this.http.json("POST", "/bounces", { json: { Emails: emailList(emails) } });
  }

  /**
   * Removes addresses from the bounce list: they can receive your emails again.
   *
   * @param emails Addresses (array, or string separated by ";").
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/bounces/delete_bounces
   */
  async removeEmails(emails: EmailList): Promise<void> {
    await this.http.json("DELETE", "/bounces", { json: { Emails: emailList(emails) } });
  }
}

/**
 * Spam complaints: notifications sent by the email operators when recipients click on "report spam".
 * These addresses are blocked for your next sendings (contact the support to remove one).
 *
 * @see https://api.oximailing.com/doc/#/complaints
 */
export class ComplaintsAPI extends Component {
  /**
   * Gets the spam complaints received on your emails.
   *
   * @returns The complaints (empty if none).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/complaints/get_complaints
   */
  async getComplaints(): Promise<Complaint[]> {
    const json = await this.http.json("GET", "/complaints");
    return Data.listOf(json).map((d) => new Complaint(d.toObject()));
  }
}
