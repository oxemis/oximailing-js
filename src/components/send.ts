/**
 * Sending of messages.
 *
 * @module
 */

import { ErrorReason, OxiMailingError } from "../errors.ts";
import { Data } from "../internal/data.ts";
import { formatDate } from "../internal/dates.ts";
import { encodeJson } from "../internal/transport.ts";
import type { Message } from "../objects/message.ts";
import { CapacityCheck, ScheduledSending, Sending } from "../objects/sending.ts";
import { Component } from "./component.ts";

/** A planned sending to check ({@link SendAPI.checkCapacities}). */
export interface CapacityPlanning {
  /** Number of emails you intend to send. */
  nbMails: number;
  /** Planned date (absent or null: immediate sending; 90 days ahead at most). */
  date?: Date | null | undefined;
}

/**
 * Sending of messages: send now or schedule, check the sending capacity, manage the scheduled sendings.
 *
 * @see https://api.oximailing.com/doc/#/send
 */
export class SendAPI extends Component {
  /**
   * Sends a message (now, or at its scheduled date).
   *
   * Each call is followed by a pause of one second on the API side: send many recipients per message, or
   * several messages with {@link SendAPI.sendMultiple}, rather than one call per email.
   *
   * Errors worth handling ({@link OxiMailingError}):
   * - 400 with `reason === ErrorReason.UNKNOWN_MERGE_FIELDS`: `{{fields}}` of the message are missing in the
   *   MetaData of recipients (`details` says which ones);
   * - 403: sender not validated, CC/BCC filtered, option reserved to premium accounts...;
   * - 406 with `reason === ErrorReason.DATA_QUALITY`: too many invalid or filtered recipients, the sending
   *   is refused;
   * - 413: message too large.
   *
   * @param message The message to send.
   * @returns Result: sending ID, accepted and blocked recipients.
   * @throws {OxiMailingError} also when the message has both named recipients and a list
   * @see https://api.oximailing.com/doc/#/send/post_send
   */
  async send(message: Message): Promise<Sending> {
    return await this.sendJson(encodeJson(message));
  }

  /**
   * Sends several messages in one call (one sending each). The API checks them all before sending any: if
   * one is refused, none is sent.
   *
   * @param messages The messages to send.
   * @returns One result per message, in the same order.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/send/post_send
   */
  async sendMultiple(messages: readonly Message[]): Promise<Sending[]> {
    if (messages.length === 0) return [];
    return await this.sendJsonMultiple(encodeJson(messages));
  }

  /**
   * Sends a message given as its JSON representation (a string, or an object serialized as JSON). When the
   * JSON holds several sendings (an array), the result of the first one is returned: use
   * {@link SendAPI.sendJsonMultiple} to get all of them.
   *
   * @param json The JSON representation of the message (see https://api.oximailing.com/doc/#/send/post_send).
   * @returns Result: sending ID, accepted and blocked recipients.
   * @throws {OxiMailingError}
   */
  async sendJson(json: string | object): Promise<Sending> {
    const results = await this.sendJsonMultiple(json);
    const first = results[0];
    if (first === undefined) {
      throw OxiMailingError.library("Empty answer from API to /send.", ErrorReason.INVALID_RESPONSE);
    }
    return first;
  }

  /**
   * Sends one or several sendings given as JSON (an object or an array of objects).
   *
   * @param json A string, or an object / array serialized as JSON.
   * @returns One result per sending.
   * @throws {OxiMailingError}
   */
  async sendJsonMultiple(json: string | object): Promise<Sending[]> {
    const body = typeof json === "string" ? json : encodeJson(json);
    const answer = await this.http.json("POST", "/send", { json: body });
    if (Array.isArray(answer)) return Data.listOf(answer).map((d) => new Sending(d.toObject()));
    if (answer !== null && typeof answer === "object") return [new Sending(answer)];
    return [];
  }

  /**
   * Checks whether a sending will be possible, without sending anything: nothing is reserved and no credit
   * is consumed. Checks the available volume (subscription of the period and credits, minus what is already
   * sent or scheduled), the maximum per sending and the daily quota.
   *
   * @param nbMails     Number of emails you intend to send.
   * @param sendingDate Planned date (absent or null: immediate sending; 90 days ahead at most).
   * @throws {OxiMailingError} 400 for a non-positive number or an invalid date
   * @see https://api.oximailing.com/doc/#/send/post_send_check
   */
  async checkCapacity(nbMails: number, sendingDate?: Date | null): Promise<CapacityCheck> {
    return await this.checkCapacities([{ nbMails, date: sendingDate ?? null }]);
  }

  /**
   * Checks several planned sendings at once. They are evaluated one after another and see each other: two
   * sendings of 600 emails against a quota of 1000 per day make the second one fail.
   *
   * @param plannings The planned sendings.
   * @throws {OxiMailingError}
   * @throws {OxiMailingError} 666 when `plannings` is empty
   * @see https://api.oximailing.com/doc/#/send/post_send_check
   */
  async checkCapacities(plannings: readonly CapacityPlanning[]): Promise<CapacityCheck> {
    if (plannings.length === 0) {
      throw OxiMailingError.library("At least one sending to check is required.");
    }
    const payload = plannings.map((planning) => {
      const item: Record<string, unknown> = { NbMails: planning.nbMails };
      if (planning.date !== undefined && planning.date !== null) item["ScheduledDateTime"] = formatDate(planning.date);
      return item;
    });
    const json = await this.http.json("POST", "/send/check", { json: payload.length === 1 ? payload[0] : payload });
    return new CapacityCheck(json);
  }

  /**
   * Gets the scheduled sendings that are not sent yet.
   *
   * @returns The scheduled sendings (empty if none).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/send/get_scheduled
   */
  async getScheduled(): Promise<ScheduledSending[]> {
    const json = await this.http.json("GET", "/scheduled");
    return Data.listOf(json).map((d) => new ScheduledSending(d.toObject()));
  }

  /**
   * Cancels a scheduled sending.
   *
   * @param sendingId The ID of the sending to cancel.
   * @throws {OxiMailingError} 404 when the sending is not found
   * @see https://api.oximailing.com/doc/#/send/delete_scheduled
   */
  async deleteScheduled(sendingId: number): Promise<void> {
    await this.http.json("DELETE", "/scheduled", { query: { sendingid: sendingId } });
  }
}
