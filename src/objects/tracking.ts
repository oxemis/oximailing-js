/**
 * Tracking: events, statistics, reports and callbacks.
 *
 * @module
 */

import { Data, decodeNested, isRecord } from "../internal/data.ts";
import { ApiObject } from "./base.ts";

/** Types of events ({@link TrackingAPI.getEvents} filter and {@link Event.eventType}). */
export const EventType = {
  /** Every type of event (filter value only, never the type of an event). */
  ALL: "all",
  CLICK: "click",
  OPEN: "open",
  UNSUB: "unsub",
  SOFT_BOUNCE: "softbounce",
  HARD_BOUNCE: "hardbounce",
  /** Only available on selected accounts, please contact the support. */
  SENT: "sent",
  COMPLAINT: "complaint",
} as const;

/** One of the {@link EventType} values. */
export type EventType = (typeof EventType)[keyof typeof EventType];

/**
 * An event recorded on a tracked email (open, click, unsubscription, bounce, complaint...).
 *
 * @see https://api.oximailing.com/doc/#/tracking/get_events
 */
export class Event extends ApiObject {
  /** ID of the sending. */
  readonly sendingId: number;
  /** Date and time of the event (null if unknown). */
  readonly eventDate: Date | null;
  /** Email address at the origin of the event. */
  readonly eventEmail: string;
  /** Type of the event: one of the {@link EventType} values (except "all"). */
  readonly eventType: string;
  /** Additional information, for example the clicked "URL" of a click or the "EmailingName" of the campaign. */
  readonly eventInfo: Record<string, unknown>;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.sendingId = data.int("SendingId");
    this.eventDate = data.instant("EventDate");
    this.eventEmail = data.string("EventEmail");
    this.eventType = data.string("EventType");
    const infos = decodeNested(data.raw("EventInfos"));
    this.eventInfo = isRecord(infos) ? infos : Array.isArray(infos) ? Object.fromEntries(infos.entries()) : {};
  }
}

/**
 * URL of a tracking report ({@link TrackingAPI.getReports}). Sendings of the same tracking campaign share
 * one report.
 *
 * @see https://api.oximailing.com/doc/#/tracking/get_report
 */
export class Report extends ApiObject {
  /** Sendings covered by the report. */
  readonly sendingIds: number[];
  /** URL of the report. */
  readonly url: string;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.sendingIds = data.intList("SendingId");
    this.url = data.string("ReportUrl");
  }
}

/**
 * Statistics of tracked sendings ({@link TrackingAPI.getStatistics}): counters summed over every
 * requested sending.
 *
 * @see https://api.oximailing.com/doc/#/tracking/get_statistics
 */
export class Statistics extends ApiObject {
  /** Emails sent. */
  readonly nbSent: number;
  /** Hard bounces. */
  readonly nbBouncesHard: number;
  /** Soft bounces. */
  readonly nbBouncesSoft: number;
  /** Distinct recipients who opened. */
  readonly nbOpeners: number;
  /** Opens (actions). */
  readonly nbOpens: number;
  /** Distinct recipients who clicked. */
  readonly nbClickers: number;
  /** Clicks (actions). */
  readonly nbClicks: number;
  /** Unsubscribed recipients. */
  readonly nbUnsubs: number;
  /** Sendings with tracking found (summed statistics only). */
  readonly sendingIds: number[];
  /** Requested sendings without tracking. */
  readonly sendingIdsNotFound: number[];
  /** Start of the period, when the statistics were asked between two dates. */
  readonly startDate: Date | null;
  /** End of the period, when the statistics were asked between two dates. */
  readonly endDate: Date | null;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.nbSent = data.int("NbSent");
    this.nbBouncesHard = data.int("NbBouncesHard");
    this.nbBouncesSoft = data.int("NbBouncesSoft");
    this.nbOpeners = data.int("NbOpeners");
    this.nbOpens = data.int("NbOpens");
    this.nbClickers = data.int("NbClickers");
    this.nbClicks = data.int("NbClicks");
    this.nbUnsubs = data.int("NbUnsubs");
    this.sendingIds = data.intList("SendingIds");
    this.sendingIdsNotFound = data.intList("SendingIdsNotFound");
    this.startDate = data.instant("x-startdate");
    this.endDate = data.instant("x-enddate");
  }
}

/**
 * Statistics of one sending ({@link TrackingAPI.getStatisticsBySending}).
 *
 * Rates: divide clicks and unsubscriptions by `nbRecipients`, and opens by `nbConsenting` (recipients who
 * accepted open tracking), falling back to `nbRecipients` for this sending when `nbConsenting` is null.
 */
export class SendingStatistics extends Statistics {
  /** ID of the sending. */
  readonly sendingId: number;
  /** Tracking campaign of the sending (shared by the sendings of the same campaign). */
  readonly campaignId: string;
  /** Name of the campaign. */
  readonly campaignName: string;
  /** Creation date of the campaign. */
  readonly campaignCreatedOn: Date | null;
  /** Recipients selected for the sending (null if not reported by the tracking server). */
  readonly nbRecipients: number | null;
  /** Recipients who consented to open tracking (null if unknown). */
  readonly nbConsenting: number | null;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.sendingId = data.int("SendingId");
    this.campaignId = data.string("CampaignId");
    this.campaignName = data.string("CampaignName");
    this.campaignCreatedOn = data.instant("CampaignCreatedOn");
    this.nbRecipients = data.nullableInt("NbRecipients");
    this.nbConsenting = data.nullableInt("NbConsenting");
  }
}

/** Statistics with one entry per sending ({@link TrackingAPI.getStatisticsBySending}). */
export class StatisticsBySending {
  /** One entry per sending. */
  readonly sendings: SendingStatistics[];
  /** Requested sendings without tracking. */
  readonly sendingIdsNotFound: number[];
  /** Start of the period (null when asked by sending IDs). */
  readonly startDate: Date | null;
  /** End of the period (null when asked by sending IDs). */
  readonly endDate: Date | null;

  constructor(sendings: SendingStatistics[], sendingIdsNotFound: number[], startDate: Date | null, endDate: Date | null) {
    this.sendings = sendings;
    this.sendingIdsNotFound = sendingIdsNotFound;
    this.startDate = startDate;
    this.endDate = endDate;
  }
}

/**
 * The callback URL of a tracking account: OxiMailing posts the recorded events to it.
 *
 * @see https://api.oximailing.com/doc/#/callbacks/get_callbacks
 */
export class Callback extends ApiObject {
  /** Callback URL. */
  readonly url: string;
  /** Minimum time between two calls, in seconds (value of the API). */
  readonly minIntervalSeconds: number;
  /** Last successful call (null if none). */
  readonly lastOk: Date | null;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.url = data.string("URL");
    this.minIntervalSeconds = data.int("MinInterval");
    this.lastOk = data.instant("LastOK");
  }
}
