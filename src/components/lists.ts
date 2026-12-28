/**
 * Contact lists and their contacts.
 *
 * @module
 */

import { OxiMailingError } from "../errors.ts";
import { Data, isRecord } from "../internal/data.ts";
import { encodeJson } from "../internal/transport.ts";
import {
  type Contact,
  ContactDeleteResult,
  ContactImportMode,
  ContactImportResult,
  ContactList,
  ContactPage,
} from "../objects/lists.ts";
import { Recipient } from "../objects/message.ts";
import { Component, type EmailList, emailList } from "./component.ts";

/** Options of {@link ListsAPI.getLists}. */
export interface GetListsOptions {
  /** Also get the label and type of the fields, and the base fields (default false). */
  withTypes?: boolean | undefined;
  /** Count the contacts of each list (default true). false is much faster on large accounts: `nbContacts` is then null. */
  withCounts?: boolean | undefined;
}

/** Options of {@link ListsAPI.getContacts}. */
export interface GetContactsOptions {
  /** Maximum number of contacts (absent: all of them). */
  limit?: number | undefined;
  /** Number of contacts to skip (0-based). */
  offset?: number | undefined;
}

/** Options of {@link ListsAPI.setTrackingConsent}. */
export interface SetTrackingConsentOptions {
  /**
   * Replace the choice made by the recipients themselves (default false). Only if they have since told you of
   * a different choice.
   */
  overwriteRecipientChoice?: boolean | undefined;
}

/**
 * Contacts to add to a list:
 * - a list of addresses: `["jane@example.com", "joe@example.com"]`;
 * - addresses with their fields: `{ "jane@example.com": { CustomerName: "Jane", CustomerId: 12 } }`;
 * - a list of rows with an "email" key: `[{ email: "jane@example.com", CustomerName: "Jane" }]`.
 */
export type ContactsInput =
  | readonly string[]
  | Record<string, Record<string, unknown>>
  | ReadonlyArray<string | Record<string, unknown>>;

function normalizeContacts(contacts: ContactsInput): unknown {
  if (!Array.isArray(contacts)) return contacts;
  const rows = contacts as ReadonlyArray<unknown>;
  if (!rows.some((c) => isRecord(c))) return rows;
  const result: Record<string, Record<string, unknown>> = {};
  for (const contact of rows) {
    if (typeof contact === "string") {
      result[contact] = {};
      continue;
    }
    if (!isRecord(contact)) continue;
    let email: string | null = null;
    const fields: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(contact)) {
      if (key.toLowerCase() === "email" && typeof value === "string") {
        email = value;
      } else {
        fields[key] = value;
      }
    }
    if (email === null) {
      throw OxiMailingError.library("Each contact must have an 'email'.");
    }
    result[email] = fields;
  }
  return result;
}

function headerInt(value: string | null): number | null {
  if (value === null || !/^\s*-?\d+\s*$/.test(value)) return null;
  return Number.parseInt(value.trim(), 10);
}

/**
 * Contact lists managed in OxiMailing, and their contacts.
 * To send a message to a list, see {@link Message.setList}.
 *
 * @see https://api.oximailing.com/doc/#/contacts
 */
export class ListsAPI extends Component {
  /**
   * Gets your contact lists.
   *
   * @param options `withTypes`, `withCounts`.
   * @returns The lists (empty if you have no list).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/contacts/get_lists
   */
  async getLists(options: GetListsOptions = {}): Promise<ContactList[]> {
    const json = await this.http.json("GET", "/lists", {
      query: {
        withTypes: options.withTypes === true ? "true" : undefined,
        withCounts: options.withCounts === false ? "0" : undefined,
      },
    });
    return Data.listOf(json).map((d) => new ContactList(d.toObject()));
  }

  /**
   * Gets one contact list.
   *
   * @param listId  ID of the list.
   * @param options `withTypes`: also get the label and type of the fields, and the base fields.
   * @returns The list, or null when there is no list with this ID.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/contacts/get_lists__ListId_
   */
  async getList(listId: number, options: { withTypes?: boolean | undefined } = {}): Promise<ContactList | null> {
    let json: unknown;
    try {
      json = await this.http.json("GET", `/lists/${encodeURIComponent(String(listId))}`, {
        query: { withTypes: options.withTypes === true ? "true" : undefined },
      });
    } catch (error) {
      if (error instanceof OxiMailingError && error.httpStatus === 404) return null;
      throw error;
    }
    return json === null ? null : new ContactList(json);
  }

  /**
   * Creates an empty list.
   *
   * @param name        Name of the list.
   * @param extraFields Custom fields stored with each contact, in addition to the base fields
   *                    (e.g. `["CustomerName", "CustomerId"]`).
   * @returns The new list.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/contacts/post_lists_
   */
  async createList(name: string, extraFields: readonly string[] = []): Promise<ContactList> {
    const json = await this.http.json("POST", "/lists", {
      form: { name, structure: extraFields.length > 0 ? extraFields.join(";") : undefined },
    });
    return new ContactList(json);
  }

  /**
   * Renames a list.
   *
   * @returns The list, updated.
   * @throws {OxiMailingError} 404 when there is no list with this ID
   * @see https://api.oximailing.com/doc/#/contacts/post_lists__ListId__rename
   */
  async renameList(listId: number, newName: string): Promise<ContactList> {
    const json = await this.http.json("POST", `/lists/${encodeURIComponent(String(listId))}/rename`, { form: { name: newName } });
    return new ContactList(json);
  }

  /**
   * Deletes a list and its contacts, permanently.
   *
   * @throws {OxiMailingError} 404 when there is no list with this ID
   * @see https://api.oximailing.com/doc/#/contacts/delete_lists__ListId_
   */
  async deleteList(listId: number): Promise<void> {
    await this.http.json("DELETE", `/lists/${encodeURIComponent(String(listId))}`);
  }

  /**
   * Gets the contacts of a list, all of them or one page, with the pagination counters of the
   * x-contacts-* headers.
   *
   * @param listId  ID of the list.
   * @param options `limit`, `offset`.
   * @throws {OxiMailingError} 404 when there is no list with this ID
   * @see https://api.oximailing.com/doc/#/contacts/get_lists__ListId__contacts
   */
  async getContacts(listId: number, options: GetContactsOptions = {}): Promise<ContactPage> {
    const { json, headers } = await this.http.jsonWithHeaders("GET", `/lists/${encodeURIComponent(String(listId))}/contacts`, {
      query: { limit: options.limit, offset: options.offset },
    });
    const rows: unknown[] = Array.isArray(json) ? json : isRecord(json) ? Object.values(json) : [];
    const contacts: Contact[] = rows.filter((row): row is Contact => isRecord(row)).map((row) => ({ ...row }));
    return new ContactPage(
      contacts,
      headerInt(headers.get("x-contacts-from")),
      headerInt(headers.get("x-contacts-to")),
      headerInt(headers.get("x-contacts-nbcontacts")),
    );
  }

  /**
   * Iterates over every contact of a list, page by page.
   *
   * ```ts
   * for await (const contact of client.listsAPI.iterateContacts(45)) console.log(contact.email);
   * ```
   *
   * @param listId  ID of the list.
   * @param options `pageSize`: contacts per call (default 1000).
   * @throws {OxiMailingError}
   */
  async *iterateContacts(listId: number, options: { pageSize?: number | undefined } = {}): AsyncGenerator<Contact, void, undefined> {
    const pageSize = Math.max(1, Math.trunc(options.pageSize ?? 1000));
    let offset = 0;
    while (true) {
      const current = await this.getContacts(listId, { limit: pageSize, offset });
      yield* current.contacts;
      offset += current.count;
      if (current.count < pageSize || (current.total !== null && offset >= current.total)) return;
    }
  }

  /**
   * Adds contacts to a list (sent in the body of the request). Fields must exist in the list (see
   * {@link ListsAPI.createList}).
   *
   * @param listId   ID of the list.
   * @param contacts Addresses, addresses with their fields, or rows with an "email" key (see {@link ContactsInput}).
   * @param mode     What to do with contacts already in the list: "ignore" (default), "insert" or "update".
   * @throws {OxiMailingError} 404 when there is no list with this ID
   * @throws {OxiMailingError} 666 when a row has no "email"
   * @see https://api.oximailing.com/doc/#/contacts/post_lists__ListId__contacts
   */
  async addContacts(
    listId: number,
    contacts: ContactsInput,
    mode: ContactImportMode | string = ContactImportMode.IGNORE,
  ): Promise<ContactImportResult> {
    const json = await this.http.json("POST", `/lists/${encodeURIComponent(String(listId))}/contacts`, {
      form: { contacts: encodeJson(normalizeContacts(contacts)), mode },
    });
    return new ContactImportResult(json);
  }

  /**
   * Sets the consent to open tracking (GDPR / French CNIL) of contacts of a list. Their other fields are not
   * changed; an address which is not in the list yet is added to it.
   *
   * When recipients made a different choice themselves (consent link of your emails, subscription form), their
   * choice is kept: see {@link ContactImportResult.consentKept}.
   *
   * @param listId   ID of the list.
   * @param consents Consent by address: `{ "jane@example.com": true, "joe@example.com": false }`.
   * @param options  `overwriteRecipientChoice`: replace the choice made by the recipients themselves.
   * @throws {OxiMailingError} 404 when there is no list with this ID
   * @throws {OxiMailingError} 666 when a consent is not a boolean
   * @see https://api.oximailing.com/doc/#/contacts/post_lists__ListId__contacts
   */
  async setTrackingConsent(
    listId: number,
    consents: Readonly<Record<string, boolean>>,
    options: SetTrackingConsentOptions = {},
  ): Promise<ContactImportResult> {
    const contacts: Record<string, Record<string, unknown>> = {};
    for (const [email, consent] of Object.entries(consents)) {
      if (typeof consent !== "boolean") {
        throw OxiMailingError.library("Each consent must be a boolean, by address.");
      }
      contacts[email] = { [Recipient.TRACKING_CONSENT_KEY]: consent };
    }
    const json = await this.http.json("POST", `/lists/${encodeURIComponent(String(listId))}/contacts`, {
      form: {
        contacts: encodeJson(contacts),
        mode: ContactImportMode.UPDATE,
        overwriteRecipientChoice: options.overwriteRecipientChoice === true ? "1" : undefined,
      },
    });
    return new ContactImportResult(json);
  }

  /**
   * Deletes contacts from a list, permanently. The API reads the addresses from the URL only for this route.
   *
   * @param listId ID of the list.
   * @param emails Addresses (array, or string separated by ";").
   * @throws {OxiMailingError} 404 when there is no list with this ID
   * @see https://api.oximailing.com/doc/#/contacts/delete_lists__ListId__contacts
   */
  async deleteContacts(listId: number, emails: EmailList): Promise<ContactDeleteResult> {
    const json = await this.http.json("DELETE", `/lists/${encodeURIComponent(String(listId))}/contacts`, {
      query: { emails: emailList(emails).join(";") },
    });
    return new ContactDeleteResult(json);
  }
}
