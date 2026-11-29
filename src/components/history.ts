/**
 * History of the sendings, delivery logs, and tools.
 *
 * @module
 */

import { Data } from "../internal/data.ts";
import { formatOptionalDate } from "../internal/dates.ts";
import { type HistorySource, HistorySending, HistoryLog, HistoryType } from "../objects/history.ts";
import { LinkCheck, SpfCheck } from "../objects/tools.ts";
import { Component } from "./component.ts";

/** Options of {@link HistoryAPI.getSendings}. */
export interface HistoryOptions {
  /** Kind of sendings: "all" (default), "smtp", "campaign" or "api" (see {@link HistoryType}). */
  type?: HistoryType | string | undefined;
  /** Minimum date of the sendings. */
  start?: Date | undefined;
  /** Maximum date of the sendings. */
  end?: Date | undefined;
  /** Only this sending. */
  sendingId?: number | undefined;
  /** Only the sendings made with this tool: "software", "app" or "api" (see {@link HistorySource}; excludes SMTP sendings). */
  source?: HistorySource | string | undefined;
}

/** Period of {@link HistoryAPI.getLogs}. */
export interface LogsOptions {
  /** Minimum date. */
  start?: Date | undefined;
  /** Maximum date. */
  end?: Date | undefined;
}

/**
 * History of your sendings, and delivery logs.
 *
 * @see https://api.oximailing.com/doc/#/history
 */
export class HistoryAPI extends Component {
  /**
   * Gets the sendings made on your account.
   *
   * Period: no date = the last 7 days; only `end`: from `end` - 7 days; only `start`: until `start` + 7
   * days; 700 days at most.
   *
   * @param options Type, period, sending, source.
   * @returns The sendings, most recent first (empty if none).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/history/get_history
   */
  async getSendings(options: HistoryOptions = {}): Promise<HistorySending[]> {
    const json = await this.http.json("GET", "/history", {
      query: {
        type: options.type ?? HistoryType.ALL,
        start: formatOptionalDate(options.start),
        end: formatOptionalDate(options.end),
        sendingid: options.sendingId,
        source: options.source,
      },
    });
    return Data.of(json)
      .dataList("data")
      .map((d) => new HistorySending(d.toObject()));
  }

  /**
   * Gets the delivery logs of an address: the technical answers of the server of the recipient. Logs must
   * be activated on your account: contact the support (HTTP 503 otherwise).
   *
   * Period: no date = the last 7 days; 7 days at most.
   *
   * @param email   Address of the recipient (the API reads it from the URL only).
   * @param options Period.
   * @returns The logs (empty if none).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/history/get_history_logs
   */
  async getLogs(email: string, options: LogsOptions = {}): Promise<HistoryLog[]> {
    const json = await this.http.json("GET", "/history/logs", {
      query: { email, start: formatOptionalDate(options.start), end: formatOptionalDate(options.end) },
    });
    return Data.listOf(json).map((d) => new HistoryLog(d.toObject()));
  }
}

/**
 * Emailing tools.
 *
 * @see https://api.oximailing.com/doc/#/tools
 */
export class ToolsAPI extends Component {
  /**
   * Checks the syntax and the validity of the SPF record of any domain (RFC 7208). To check that one of
   * your domains is prepared for OxiMailing, see {@link DomainsAPI.checkSpf}.
   *
   * @param domain Domain to analyze (e.g. "example.com").
   * @throws {OxiMailingError} 400 for an invalid domain
   * @see https://api.oximailing.com/doc/#/tools/get_tools_checkspf
   */
  async checkSpf(domain: string): Promise<SpfCheck> {
    return new SpfCheck(await this.http.json("GET", "/tools/checkspf", { query: { domain } }));
  }

  /**
   * Checks the links of an HTML content: format, and for HTTP(S) links, that they answer. The HTML is
   * posted in the body of the request (no length limit of the URL).
   *
   * @param html HTML code to check.
   * @returns One entry per link (empty when the HTML has no link).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/tools/get_tools_checklinks
   */
  async checkLinks(html: string): Promise<LinkCheck[]> {
    const json = await this.http.json("POST", "/tools/checklinks", { form: { html } });
    return Data.listOf(json).map((d) => new LinkCheck(d.toObject()));
  }
}
