/**
 * The client of the OxiMailing API.
 *
 * @module
 */

import { CallbacksAPI, SendersAPI, TrackingAccountsAPI, UserAPI } from "./components/account.ts";
import { CloudAPI } from "./components/cloud.ts";
import { DomainsAPI } from "./components/domains.ts";
import { BlacklistsAPI, BouncesAPI, ComplaintsAPI } from "./components/exclusion.ts";
import { HistoryAPI, ToolsAPI } from "./components/history.ts";
import { ListsAPI } from "./components/lists.ts";
import { SendAPI } from "./components/send.ts";
import { TrackingAPI } from "./components/tracking.ts";
import { utf8ToBase64 } from "./internal/encoding.ts";
import { type ClientOptions, Transport } from "./internal/transport.ts";

/**
 * API client for OxiMailing (https://api.oximailing.com/doc/).
 *
 * Every feature of the API is exposed by a component, available as a property:
 *
 * - `userAPI`             : your account (credits, subscription, tracking accounts...)
 * - `sendersAPI`          : authorized senders
 * - `domainsAPI`          : authenticated domains, tracking links, SPF checks, reserved domains
 * - `sendAPI`             : send now or schedule a message, check the sending capacity, scheduled sendings
 * - `listsAPI`            : contact lists and their contacts
 * - `blacklistsAPI`       : unsubscribe lists (unsubscribed recipients, one per tracking account)
 * - `bouncesAPI`          : bounce list (invalid addresses)
 * - `complaintsAPI`       : spam complaints
 * - `trackingAPI`         : events, statistics and report URLs of tracked sendings
 * - `trackingAccountsAPI` : tracking accounts
 * - `historyAPI`          : sendings history and delivery logs
 * - `callbacksAPI`        : URL called when events are recorded
 * - `cloudAPI`            : files and campaigns stored on the OxiMailing cloud
 * - `toolsAPI`            : SPF and links checkers
 *
 * ```ts
 * import { OxiMailingClient } from "@oxemis/oximailing";
 *
 * const client = new OxiMailingClient("API_LOGIN", "API_PASSWORD");
 * const user = await client.userAPI.getUser();
 * ```
 */
export class OxiMailingClient {
  /** Your account (credits, subscription, tracking accounts...). */
  readonly userAPI: UserAPI;
  /** Authorized senders. */
  readonly sendersAPI: SendersAPI;
  /** Authenticated domains, tracking links, SPF checks, reserved domains. */
  readonly domainsAPI: DomainsAPI;
  /** Bounce list (invalid addresses). */
  readonly bouncesAPI: BouncesAPI;
  /** Unsubscribe lists (unsubscribed recipients, one per tracking account; historical route /blacklists). */
  readonly blacklistsAPI: BlacklistsAPI;
  /** Spam complaints. */
  readonly complaintsAPI: ComplaintsAPI;
  /** Send now or schedule a message, check the sending capacity, scheduled sendings. */
  readonly sendAPI: SendAPI;
  /** Events, statistics and report URLs of tracked sendings. */
  readonly trackingAPI: TrackingAPI;
  /** Contact lists and their contacts. */
  readonly listsAPI: ListsAPI;
  /** Files and campaigns stored on the OxiMailing cloud. */
  readonly cloudAPI: CloudAPI;
  /** URL called when events are recorded. */
  readonly callbacksAPI: CallbacksAPI;
  /** Sendings history and delivery logs. */
  readonly historyAPI: HistoryAPI;
  /** Tracking accounts. */
  readonly trackingAccountsAPI: TrackingAccountsAPI;
  /** SPF and links checkers. */
  readonly toolsAPI: ToolsAPI;

  readonly #auth: string;
  readonly #transport: Transport;

  /**
   * @param apiLogin    API login (create your API keys in your account: https://account.oxemis.com).
   * @param apiPassword API password.
   * @param options     Optional settings: base URL, timeout (ms), retries on HTTP 429, User-Agent suffix, fetch.
   * @throws {TypeError} when an option is unknown or invalid
   */
  constructor(apiLogin: string, apiPassword: string, options: ClientOptions = {}) {
    this.#auth = utf8ToBase64(`${apiLogin}:${apiPassword}`);
    const transport = new Transport(apiLogin, apiPassword, options);
    this.#transport = transport;

    this.userAPI = new UserAPI(transport);
    this.sendersAPI = new SendersAPI(transport);
    this.domainsAPI = new DomainsAPI(transport);
    this.bouncesAPI = new BouncesAPI(transport);
    this.blacklistsAPI = new BlacklistsAPI(transport);
    this.complaintsAPI = new ComplaintsAPI(transport);
    this.sendAPI = new SendAPI(transport);
    this.trackingAPI = new TrackingAPI(transport);
    this.listsAPI = new ListsAPI(transport);
    this.cloudAPI = new CloudAPI(transport);
    this.callbacksAPI = new CallbacksAPI(transport);
    this.historyAPI = new HistoryAPI(transport);
    this.trackingAccountsAPI = new TrackingAccountsAPI(transport);
    this.toolsAPI = new ToolsAPI(transport);
  }

  /** Base64 of "login:password" (the value of the HTTP Basic authorization, without the "Basic " prefix). */
  getAuth(): string {
    return this.#auth;
  }

  /** Base URL of the API (without trailing slash). */
  getBaseUrl(): string {
    return this.#transport.baseUrl;
  }

  /** User-Agent header sent with every request. */
  getUserAgent(): string {
    return this.#transport.userAgent;
  }
}
