/**
 * Account: user, senders, tracking accounts, callbacks.
 *
 * @module
 */

import { Data } from "../internal/data.ts";
import { Callback } from "../objects/tracking.ts";
import { SenderList, TrackingAccount, User } from "../objects/user.ts";
import { Component, trackingAccount } from "./component.ts";

/** Languages of the emails, guides and reports of the API. */
export const Language = {
  EN: "en",
  FR: "fr",
} as const;

/** One of the {@link Language} values. */
export type Language = (typeof Language)[keyof typeof Language];

/**
 * Your OxiMailing account.
 *
 * @see https://api.oximailing.com/doc/#/user
 */
export class UserAPI extends Component {
  /**
   * Gets information about your account: company name, credits and their validity, subscription, daily
   * limit, features of the API, tracking accounts, SMTP access, scheduled maintenance.
   *
   * @returns Current user information.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/user/get_user
   */
  async getUser(): Promise<User> {
    return new User(await this.http.json("GET", "/user"));
  }
}

/**
 * Authorized senders. To send from an address, it must be a validated sender (or belong to an
 * authenticated domain, see {@link DomainsAPI}). When you add an address, a validation email is sent to
 * it; the address stays "pending" until the link of this email is clicked.
 *
 * @see https://api.oximailing.com/doc/#/senders
 */
export class SendersAPI extends Component {
  /**
   * Gets the validated and pending senders in one call.
   *
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/senders/get_senders
   */
  async getSenders(): Promise<SenderList> {
    return new SenderList(await this.http.json("GET", "/senders"));
  }

  /**
   * Gets the addresses that can be used as sender.
   *
   * @returns Validated senders (empty if none).
   * @throws {OxiMailingError}
   */
  async getValidatedSenders(): Promise<string[]> {
    return (await this.getSenders()).validated;
  }

  /**
   * Gets the addresses waiting for validation.
   *
   * @returns Pending senders (empty if none).
   * @throws {OxiMailingError}
   */
  async getPendingSenders(): Promise<string[]> {
    return (await this.getSenders()).pending;
  }

  /**
   * Adds a sender. A validation email is sent to the address (in the body of the request, not in the
   * URL): it becomes a validated sender once the link of this email is clicked.
   *
   * @param email    Address to add.
   * @param language Language of the validation email: "en" (default) or "fr".
   * @throws {OxiMailingError} 400 when the address is invalid
   * @see https://api.oximailing.com/doc/#/senders/post_senders
   */
  async addSender(email: string, language: Language | string = Language.EN): Promise<void> {
    await this.http.json("POST", "/senders", { form: { email, lng: language } });
  }

  /**
   * Removes a sender. The API reads the address from the URL only for this route.
   *
   * @param email Address to remove.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/senders/delete_senders
   */
  async deleteSender(email: string): Promise<void> {
    await this.http.json("DELETE", "/senders", { query: { email } });
  }
}

/**
 * Tracking accounts. Each one has its own unsubscribe list and records its own events.
 *
 * @see https://api.oximailing.com/doc/#/tracking/get_trackingaccounts
 */
export class TrackingAccountsAPI extends Component {
  /** Maximum length of a caption. */
  static readonly CAPTION_MAX_LENGTH: 25 = 25;

  /**
   * Gets your tracking accounts.
   *
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/tracking/get_trackingaccounts
   */
  async getTrackingAccounts(): Promise<TrackingAccount[]> {
    const json = await this.http.json("GET", "/trackingaccounts");
    return Data.listOf(json).map((d) => new TrackingAccount(d.toObject()));
  }

  /**
   * Gives an internal caption to a tracking account (never shown to your recipients).
   *
   * @param trackingAccountId ID of the tracking account.
   * @param caption           New caption (25 characters at most; "" removes it).
   * @throws {OxiMailingError} 400 when the tracking account is unknown
   * @see https://api.oximailing.com/doc/#/tracking/post_trackingaccounts
   */
  async renameTrackingAccount(trackingAccountId: string, caption: string): Promise<void> {
    await this.http.json("POST", "/trackingaccounts", { form: { trackingaccountid: trackingAccountId, caption } });
  }
}

/** Options of {@link CallbacksAPI.setCallback}. */
export interface SetCallbackOptions {
  /** Minimum time between two calls, in SECONDS (300 at least; default of the API when absent). */
  minIntervalSeconds?: number | undefined;
  /** Tracking account ("" or absent = default account). */
  trackingAccountId?: string | undefined;
}

/**
 * Callbacks: a URL of your system that OxiMailing calls when events are recorded (one per tracking
 * account).
 *
 * Your URL must answer "OK" with HTTP 200 when it is called with "test=1", and when it receives a posted
 * file "data.json" holding the events (same structure as the "data" part of the events).
 *
 * @see https://api.oximailing.com/doc/#/callbacks
 */
export class CallbacksAPI extends Component {
  /** Minimum interval between two calls of the callback, in seconds. */
  static readonly MIN_INTERVAL_SECONDS: 300 = 300;

  /**
   * Gets the callback of a tracking account.
   *
   * @param trackingAccountId Tracking account ("" or absent = default account).
   * @returns The callback, or null when none is set.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/callbacks/get_callbacks
   */
  async getCallback(trackingAccountId = ""): Promise<Callback | null> {
    const json = await this.http.json("GET", "/callbacks", { query: { trackingaccountid: trackingAccount(trackingAccountId) } });
    return json !== null && typeof json === "object" ? new Callback(json) : null;
  }

  /**
   * Sets the callback of a tracking account. The API calls the URL in test mode first: it must answer "OK".
   *
   * @param url     Your URL.
   * @param options Minimum interval, tracking account.
   * @throws {OxiMailingError} 400 when the URL is invalid or does not answer "OK"
   * @see https://api.oximailing.com/doc/#/callbacks/post_callbacks
   */
  async setCallback(url: string, options: SetCallbackOptions = {}): Promise<void> {
    await this.http.json("POST", "/callbacks", {
      form: { url, mininterval: options.minIntervalSeconds, trackingaccountid: trackingAccount(options.trackingAccountId) },
    });
  }

  /**
   * Removes the callback of a tracking account.
   *
   * @param trackingAccountId Tracking account ("" or absent = default account).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/callbacks/delete_callbacks
   */
  async deleteCallback(trackingAccountId = ""): Promise<void> {
    await this.http.json("DELETE", "/callbacks", { query: { trackingaccountid: trackingAccount(trackingAccountId) } });
  }
}
