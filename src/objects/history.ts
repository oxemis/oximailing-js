/**
 * History of the sendings and delivery logs.
 *
 * @module
 */

import { Data, decodeNested } from "../internal/data.ts";
import { ApiObject } from "./base.ts";

/** Filter of {@link HistoryAPI.getSendings} on the kind of sending. */
export const HistoryType = {
  /** Every sending. */
  ALL: "all",
  /** Emails sent through the SMTP access (grouped by hour). */
  SMTP: "smtp",
  /** Campaigns, from the OxiMailing software or from the web application. */
  CAMPAIGN: "campaign",
  /** Sendings of your own program through this API. */
  API: "api",
} as const;

/** One of the {@link HistoryType} values. */
export type HistoryType = (typeof HistoryType)[keyof typeof HistoryType];

/** Filter of {@link HistoryAPI.getSendings} on the tool used to send. */
export const HistorySource = {
  /** Sent with the OxiMailing software installed on a computer. */
  SOFTWARE: "software",
  /** Sent with the OxiMailing web application. */
  APP: "app",
  /** Sent by your own program through the API. */
  API: "api",
} as const;

/** One of the {@link HistorySource} values. */
export type HistorySource = (typeof HistorySource)[keyof typeof HistorySource];

/** Values of {@link HistorySending.type}, as returned by the API. */
export const HistorySendingType = {
  SMTP: "SMTP",
  CAMPAIGN: "Campaign",
  API: "API",
} as const;

/** Values of {@link HistorySending.source}, as returned by the API. */
export const HistorySendingSource = {
  /** Sent with the OxiMailing software installed on a computer. */
  SOFTWARE: "SOFTWARE",
  /** Sent with the OxiMailing web application. */
  APP: "APP",
  /** Sent by your own program through the API. */
  API: "API",
} as const;

/**
 * A sending of the history: a campaign, an API sending, or one hour of SMTP emails.
 * Subject, sender and source are not returned for SMTP sendings (privacy).
 *
 * @see https://api.oximailing.com/doc/#/history/get_history
 */
export class HistorySending extends ApiObject {
  /** ID of the sending. */
  readonly sendingId: number;
  /** Beginning of the sending. */
  readonly startDate: Date | null;
  /** End of the sending (for SMTP: start + 1 hour; null while a sending is in progress). */
  readonly endDate: Date | null;
  /** Server used to send the messages. */
  readonly server: string;
  /** Number of recipients (for SMTP: number of emails sent during the hour). */
  readonly totalEmails: number;
  /** One of the {@link HistorySendingType} values ("SMTP", "Campaign", "API"). */
  readonly type: string;
  /** Subject of the message (null for SMTP sendings). */
  readonly subject: string | null;
  /** Sender address (null for SMTP sendings). */
  readonly sender: string | null;
  /** Campaign name given when sending (null if none). */
  readonly campaign: string | null;
  /** Tool used to send: one of the {@link HistorySendingSource} values (null for SMTP sendings). */
  readonly source: string | null;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.sendingId = data.int("SendingId");
    this.startDate = data.instant("StartDate");
    this.endDate = data.instant("EndDate");
    this.server = data.string("Server");
    this.totalEmails = data.int("TotalEmails");
    const infos = Data.of(decodeNested(data.raw("SendingInfos")));
    this.type = infos.string("type");
    this.subject = infos.nullableString("subject");
    this.sender = infos.nullableString("sender");
    this.campaign = infos.nullableString("campaign");
    this.source = infos.nullableString("source");
  }
}

/**
 * A delivery log: the technical answer of the server of a recipient.
 *
 * @see https://api.oximailing.com/doc/#/history/get_history_logs
 */
export class HistoryLog extends ApiObject {
  /** ID of the sending, when known. */
  readonly sendingId: number | null;
  /** Address of the recipient. */
  readonly email: string;
  /** Date and time of the log line. */
  readonly date: Date | null;
  /** Log line (e.g. "to=<jane@example.com>, ... status=sent (250 OK)"). */
  readonly log: string;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.sendingId = data.nullableInt("SendingId");
    this.email = data.string("Email");
    this.date = data.instant("Date");
    this.log = data.string("Log");
  }
}
