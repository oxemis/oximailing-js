/**
 * Tracking: events, statistics, reports.
 *
 * @module
 */

import { OxiMailingError } from "../errors.ts";
import { Data } from "../internal/data.ts";
import { formatOptionalDate } from "../internal/dates.ts";
import type { Parameters } from "../internal/transport.ts";
import { Event, type EventType, Report, SendingStatistics, Statistics, StatisticsBySending } from "../objects/tracking.ts";
import { type Language } from "./account.ts";
import { Component, idList, type SendingIds, trackingAccount } from "./component.ts";

/** Options of {@link TrackingAPI.getEvents}. */
export interface EventsOptions {
  /**
   * Type(s) of events: one of the {@link EventType} values, an array of them, or a string like
   * "open,click". Default "all" ("sent" is only available on selected accounts).
   */
  type?: EventType | string | ReadonlyArray<EventType | string> | undefined;
  /** Only the events of this address. */
  email?: string | undefined;
  /** Minimum date of the events. */
  start?: Date | undefined;
  /** Maximum date of the events (excluded). */
  end?: Date | undefined;
  /** Only the events of this sending. */
  sendingId?: number | undefined;
  /** Tracking account ("" or absent = default account). */
  trackingAccountId?: string | undefined;
}

/** Sendings of {@link TrackingAPI.getStatistics}: either sending IDs, or dates (not both). */
export interface StatisticsQuery {
  /** Sending ID(s): one, an array, or "12,13". */
  sendingIds?: SendingIds | undefined;
  /** Minimum date of the sendings (only without sending IDs). */
  start?: Date | undefined;
  /** Maximum date of the sendings (only without sending IDs). */
  end?: Date | undefined;
}

/**
 * Tracking of your emails: events, statistics and report URLs.
 * Tracking must be enabled on the message ({@link Message.trackEmails}).
 *
 * @see https://api.oximailing.com/doc/#/tracking
 */
export class TrackingAPI extends Component {
  /**
   * Gets the events recorded on your tracked emails.
   *
   * Period:
   * - no date: the last 7 days;
   * - only `end`: from `end` - 7 days; only `start`: until `start` + 7 days;
   * - both dates: the period as is, without length limit;
   * - `start` can't be older than 3 years: an older start is moved to 3 years ago and the end is then
   *   recomputed to start + 7 days.
   * `end` is excluded.
   *
   * When you filter on a sending without tracking account, the other tracking accounts are searched if the
   * default one has no event for this sending (giving the account is faster).
   *
   * @param options Type(s), address, period, sending, tracking account.
   * @returns The events (empty if none).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/tracking/get_events
   */
  async getEvents(options: EventsOptions = {}): Promise<Event[]> {
    const type = options.type ?? "all";
    const json = await this.http.json("GET", "/events", {
      query: {
        type: typeof type === "string" ? type : type.map((t) => String(t).trim()).join(","),
        email: options.email === undefined || options.email === "" ? undefined : options.email,
        start: formatOptionalDate(options.start),
        end: formatOptionalDate(options.end),
        sendingid: options.sendingId === undefined || options.sendingId === 0 ? undefined : options.sendingId,
        trackingaccountid: trackingAccount(options.trackingAccountId),
      },
    });
    return Data.of(json)
      .dataList("data")
      .map((d) => new Event(d.toObject()));
  }

  /**
   * Gets the URL of the tracking report of a sending. When several reports are returned, the first one is
   * given: see {@link TrackingAPI.getReports}.
   *
   * @param sendingId ID of the sending.
   * @param lng       Language of the report: "en" (default) or "fr".
   * @returns URL of the report ("" if none).
   * @throws {OxiMailingError} 404 when the sending is unknown
   * @see https://api.oximailing.com/doc/#/tracking/get_report
   */
  async getReportUrl(sendingId: number, lng: Language | string = "en"): Promise<string> {
    const reports = await this.getReports(sendingId, lng);
    return reports[0]?.url ?? "";
  }

  /**
   * Gets the URLs of the tracking reports of one or several sendings. Sendings of the same tracking
   * campaign share one report: there is one entry per campaign.
   *
   * @param sendingIds One ID, an array of IDs, or "12,13".
   * @param lng        Language of the reports: "en" (default) or "fr".
   * @throws {OxiMailingError} 404 when no sending is known
   * @see https://api.oximailing.com/doc/#/tracking/get_report
   */
  async getReports(sendingIds: SendingIds, lng: Language | string = "en"): Promise<Report[]> {
    const json = await this.http.json("GET", "/report", { query: { sendingid: idList(sendingIds), lng } });
    return Data.listOf(json).map((d) => new Report(d.toObject()));
  }

  /**
   * Gets the statistics of sendings, summed into one object: either of the given sendings, or of the
   * sendings made between two dates.
   *
   * Dates: when only one is given, the period is 30 days; `start` can't be older than 365 days.
   *
   * ```ts
   * await client.trackingAPI.getStatistics({ sendingIds: [102639202, 102639203] });
   * await client.trackingAPI.getStatistics({ start: new Date(Date.now() - 30 * 86400_000) });
   * ```
   *
   * @param query Sending IDs, or dates.
   * @returns The statistics, or null when no tracking is found.
   * @throws {OxiMailingError}
   * @throws {OxiMailingError} 666 when both or none of sending IDs and dates are given
   * @see https://api.oximailing.com/doc/#/tracking/get_statistics
   */
  async getStatistics(query: StatisticsQuery): Promise<Statistics | null> {
    const json = await this.http.json("GET", "/statistics", { query: statisticsQuery(query, false) });
    return json !== null && typeof json === "object" ? new Statistics(json) : null;
  }

  /**
   * Gets the statistics with one entry per sending, to attribute them to your campaigns.
   * Same query as {@link TrackingAPI.getStatistics}.
   *
   * @param query Sending IDs, or dates.
   * @returns The statistics, or null when no tracking is found.
   * @throws {OxiMailingError}
   * @throws {OxiMailingError} 666 when both or none of sending IDs and dates are given
   * @see https://api.oximailing.com/doc/#/tracking/get_statistics
   */
  async getStatisticsBySending(query: StatisticsQuery): Promise<StatisticsBySending | null> {
    const json = await this.http.json("GET", "/statistics", { query: statisticsQuery(query, true) });
    if (json === null || typeof json !== "object") return null;
    const data = Data.of(json);
    const meta = data.data("query");
    return new StatisticsBySending(
      data.dataList("data").map((d) => new SendingStatistics(d.toObject())),
      data.intList("SendingIdsNotFound"),
      meta.instant("x-startdate"),
      meta.instant("x-enddate"),
    );
  }
}

function statisticsQuery(query: StatisticsQuery, bySending: boolean): Parameters {
  if (query === null || typeof query !== "object") {
    throw OxiMailingError.library("Give sending IDs or at least one date.");
  }
  const ids = query.sendingIds === undefined ? "" : idList(query.sendingIds);
  const hasDates = query.start !== undefined || query.end !== undefined;
  if (ids !== "" && hasDates) {
    throw OxiMailingError.library("Give either sending IDs or dates, not both.");
  }
  if (ids === "" && !hasDates) {
    throw OxiMailingError.library("Give sending IDs or at least one date.");
  }
  return {
    sendingid: ids !== "" ? ids : undefined,
    start: formatOptionalDate(query.start),
    end: formatOptionalDate(query.end),
    bysending: bySending ? "1" : undefined,
  };
}
