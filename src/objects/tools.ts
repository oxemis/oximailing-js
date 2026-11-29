/**
 * Results of the tools (SPF and links checkers).
 *
 * @module
 */

import { Data } from "../internal/data.ts";
import { ApiObject } from "./base.ts";

/**
 * Result of the SPF checker ({@link ToolsAPI.checkSpf}): syntax and validity of the SPF record of any
 * domain (RFC 7208).
 *
 * @see https://api.oximailing.com/doc/#/tools/get_tools_checkspf
 */
export class SpfCheck extends ApiObject {
  /** SPF record found ("" if none). */
  readonly spf: string;
  /** "OK" or "KO". */
  readonly result: string;
  /** Errors found. */
  readonly errors: string[];
  /** Warnings that don't make the record invalid. */
  readonly notices: string[];
  /** True when the record is valid. */
  readonly isValid: boolean;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.spf = data.string("SPF");
    this.result = data.string("Result");
    this.errors = data.stringList("Errors");
    this.notices = data.stringList("Notices");
    this.isValid = this.result.toUpperCase().startsWith("OK");
  }
}

/**
 * Check of one link of an HTML content ({@link ToolsAPI.checkLinks}).
 *
 * @see https://api.oximailing.com/doc/#/tools/get_tools_checklinks
 */
export class LinkCheck extends ApiObject {
  /** The link. */
  readonly link: string;
  /** True if the link has a valid format. */
  readonly formatValid: boolean;
  /** True if the link works (only checked for HTTP and HTTPS links, always true for the others). */
  readonly linkAccessible: boolean;
  /** Scheme of the URL ("https", "mailto"...). */
  readonly scheme: string;
  /** HTTP status returned by the link (null if not checked). */
  readonly status: number | null;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.link = data.string("Link");
    this.formatValid = data.bool("IsFormatValid");
    this.linkAccessible = data.bool("IsLinkAccessible");
    this.scheme = data.string("Scheme");
    this.status = data.nullableInt("Status");
  }
}
