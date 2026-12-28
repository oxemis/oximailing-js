/**
 * Contact lists and their contacts.
 *
 * @module
 */

import { Data } from "../internal/data.ts";
import { ApiObject } from "./base.ts";

/** What to do with contacts already in the list ({@link ListsAPI.addContacts}). */
export const ContactImportMode = {
  /** Contacts already in the list are not imported again. */
  IGNORE: "ignore",
  /** Every contact is imported, duplicates included. */
  INSERT: "insert",
  /** Contacts already in the list are updated with the new values. */
  UPDATE: "update",
} as const;

/** One of the {@link ContactImportMode} values. */
export type ContactImportMode = (typeof ContactImportMode)[keyof typeof ContactImportMode];

/** A field of a contact list. */
export interface FieldDefinition {
  /** Name of the field, usable as `{{key}}` in the messages. */
  key: string;
  /** Label of the field (equals `key` when the list was requested without types). */
  label: string;
  /** Type of the field ("" when the list was requested without types). */
  type: string;
}

function fields(value: unknown): FieldDefinition[] {
  if (!Array.isArray(value)) return [];
  const result: FieldDefinition[] = [];
  for (const field of value) {
    if (typeof field === "string" || typeof field === "number" || typeof field === "boolean") {
      result.push({ key: String(field), label: String(field), type: "" });
    } else {
      const data = Data.of(field);
      const key = data.string("key");
      result.push({ key, label: data.string("label", key), type: data.string("type") });
    }
  }
  return result;
}

/**
 * A contact list managed in OxiMailing.
 *
 * @see https://api.oximailing.com/doc/#/contacts/get_lists
 */
export class ContactList extends ApiObject {
  /** ID of the list. */
  readonly id: number;
  /** Name of the list. */
  readonly name: string;
  /** Number of contacts; null when the list was requested without counting (`withCounts: false`). */
  readonly nbContacts: number | null;
  /** Names (keys) of the custom fields of the list, usable as `{{Key}}` in the messages. */
  readonly extraFields: string[];
  /**
   * Custom fields of the list with their label and type. Label and type are only known when the list was
   * requested with `withTypes: true` (otherwise label = key and type = "").
   */
  readonly extraFieldDefinitions: FieldDefinition[];
  /**
   * Fields always available on a contact (email, firstName, lastName, phone, guidContact, trackingConsent).
   * Only returned when the list was requested with `withTypes: true`.
   */
  readonly baseFields: FieldDefinition[];
  /** Creation date of the list. */
  readonly createdAt: Date | null;
  /** Last update of the list. */
  readonly updatedAt: Date | null;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.id = data.int("ListId");
    this.name = data.string("ListName");
    this.nbContacts = data.nullableInt("NbContacts");
    this.extraFieldDefinitions = fields(data.raw("ExtraFields"));
    this.extraFields = this.extraFieldDefinitions.map((f) => f.key);
    this.baseFields = fields(data.raw("BaseFields"));
    this.createdAt = data.instant("CreateAt");
    this.updatedAt = data.instant("UpdateAt");
  }
}

/** A contact of a list: "id" (ID of the contact in the list), "email" and one key per field of the list. */
export type Contact = Record<string, unknown>;

/**
 * A page of contacts of a list ({@link ListsAPI.getContacts}), with the pagination counters sent by the
 * API in the x-contacts-* headers.
 */
export class ContactPage {
  /** Contacts of the page. */
  readonly contacts: Contact[];
  /** Index of the first contact of the page (x-contacts-from, equals the offset). */
  readonly from: number | null;
  /** Index of the last contact of the page (x-contacts-to). */
  readonly to: number | null;
  /** Total number of contacts of the list (x-contacts-nbcontacts). */
  readonly total: number | null;
  /** Number of contacts of this page. */
  readonly count: number;

  constructor(contacts: Contact[], from: number | null, to: number | null, total: number | null) {
    this.contacts = contacts;
    this.from = from;
    this.to = to;
    this.total = total;
    this.count = contacts.length;
  }
}

/** Result of {@link ListsAPI.addContacts} and {@link ListsAPI.setTrackingConsent}. */
export class ContactImportResult extends ApiObject {
  /** Number of contacts added. */
  readonly added: number;
  /** Number of invalid contacts (not imported). */
  readonly invalid: number;
  /** Number of contacts already in the list and ignored (mode "ignore"). */
  readonly ignored: number;
  /** Number of contacts already in the list and updated (mode "update"). */
  readonly updated: number;
  /**
   * Number of contacts whose consent to open tracking was not applied, because the recipients made a different
   * choice themselves (also counted in `updated` or `added`).
   */
  readonly consentKept: number;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.added = data.int("added");
    this.invalid = data.int("invalid");
    this.ignored = data.int("ignored");
    this.updated = data.int("updated");
    this.consentKept = data.int("consentKept");
  }
}

/** Result of {@link ListsAPI.deleteContacts}. */
export class ContactDeleteResult extends ApiObject {
  /** Number of contacts deleted. */
  readonly deleted: number;
  /** Number of addresses not found in the list. */
  readonly notFound: number;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.deleted = data.int("deleted");
    this.notFound = data.int("not_found");
  }
}
