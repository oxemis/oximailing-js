/**
 * Base of the components.
 *
 * @internal
 * @module
 */

import type { Transport } from "../internal/transport.ts";

/** Base of the components: all components of a client share its HTTP transport. */
export abstract class Component {
  readonly #transport: Transport;

  /** @internal Components are created by {@link OxiMailingClient}. */
  constructor(transport: Transport) {
    this.#transport = transport;
  }

  /** @internal */
  protected get http(): Transport {
    return this.#transport;
  }
}

/** Addresses: an array, or a string separated by ";". Trimmed, empty ones dropped. */
export type EmailList = string | readonly string[];

/** @internal */
export function emailList(emails: EmailList): string[] {
  const items = typeof emails === "string" ? emails.split(";") : emails;
  return items.map((e) => String(e).trim()).filter((e) => e !== "");
}

/** Sending IDs: one ID, an array of IDs, or a string like "12,13". */
export type SendingIds = number | string | ReadonlyArray<number | string>;

/** @internal */
export function idList(ids: SendingIds): string {
  if (typeof ids === "number") return String(ids);
  const items = typeof ids === "string" ? ids.split(",") : ids;
  return items
    .map((id) => String(id).trim())
    .filter((id) => id !== "")
    .join(",");
}

/** @internal "" (default account) is not sent. */
export function trackingAccount(id: string | undefined): string | undefined {
  return id === undefined || id === "" ? undefined : id;
}
