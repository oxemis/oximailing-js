/**
 * Domains of the account.
 *
 * @module
 */

import { Data } from "../internal/data.ts";
import { ApiObject } from "./base.ts";

/**
 * A domain registered on your account (fully authenticated or not).
 *
 * @see https://api.oximailing.com/doc/#/domains/get_domains
 */
export class Domain extends ApiObject {
  /** Domain name. */
  readonly domain: string;
  /** URL of the authentication guide of the domain (in the language asked with `lng`). */
  readonly documentation: string;
  /** True if the SPF record is valid. */
  readonly spfValid: boolean;
  /** True if the DKIM key is valid. */
  readonly dkimValid: boolean;
  /** True if the customization of the tracking links is valid. */
  readonly trckValid: boolean;
  /** True if the DMARC record is valid. */
  readonly dmarcValid: boolean;
  /**
   * Technical details of the authentication, to automate it ("Auth_detail" of the API).
   * Main keys: "SPF", "DKIM", "TRCK", "DMARC". For example:
   * - `SPF.SPF_expectedvalue`: value the SPF record must contain;
   * - `DKIM.DKIM_selector`, `DKIM.DKIM_expectedkey`: DKIM record to create;
   * - `TRCK.TRCK_dns_redirectto`: target of the CNAME of the tracking links (dns method),
   *   `TRCK.TRCK_https`, `TRCK.TRCK_url_click` / `TRCK_url_open` / `TRCK_url_unsub`,
   *   `TRCK.TRCK_files_archives`: scripts to upload (files method);
   * - `*_lastcheck` / `*_lastcheck_ok`: dates of the last checks.
   * Null if the API did not send it.
   */
  readonly authDetail: Record<string, unknown> | null;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.domain = data.string("Domain");
    this.documentation = data.string("Documentation");
    this.spfValid = data.bool("SPF_valid");
    this.dkimValid = data.bool("DKIM_valid");
    this.trckValid = data.bool("TRCK_valid");
    this.dmarcValid = data.bool("DMARC_valid");
    this.authDetail = data.record("Auth_detail");
  }
}

/**
 * A domain name bought through OxiMailing, fully managed (and authenticated) by our team.
 *
 * @see https://api.oximailing.com/doc/#/domains/get_domains_reserved
 */
export class ReservedDomain extends ApiObject {
  /** Domain name. */
  readonly domain: string;
  /** Address where the messages sent to "contact@[domain]" are redirected. */
  readonly emailRedirection: string;
  /** URL where the visitors of https://[domain] are redirected. */
  readonly webRedirection: string;
  /** Creation date of the domain (null if unknown). */
  readonly createdAt: Date | null;
  /** Expiration date of the domain (null if unknown). */
  readonly expirationDate: Date | null;
  /** True when the domain can be used (false while it is being created, or once it has expired). */
  readonly ready: boolean;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.domain = data.string("Domain");
    this.emailRedirection = data.string("EmailRedirection");
    this.webRedirection = data.string("WebRedirection");
    this.createdAt = data.instant("CreatedAt");
    this.expirationDate = data.instant("ExpirationDate");
    this.ready = data.bool("Ready");
  }
}

/**
 * SPF check of one of your domains for OxiMailing ({@link DomainsAPI.checkSpf}): the record must be valid
 * and include OxiMailing.
 *
 * @see https://api.oximailing.com/doc/#/domains/get_domains_checkspf
 */
export class DomainSpfCheck extends ApiObject {
  /** Domain checked. */
  readonly domain: string;
  /** SPF record found. */
  readonly spfValue: string;
  /** "OK", "OK (with notices)" or "KO". */
  readonly result: string;
  /** Explanation of the result (e.g. "SPF is valid but not prepared for OxiMailing"). */
  readonly detail: string;
  /** Errors found. */
  readonly errors: string[];
  /** Warnings that don't make the record invalid. */
  readonly notices: string[];
  /** True when the SPF record is valid and prepared for OxiMailing. */
  readonly isValid: boolean;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.domain = data.string("Domain");
    this.spfValue = data.string("SPF_Value");
    this.result = data.string("Result");
    this.detail = data.string("Detail");
    this.errors = data.stringList("Errors");
    this.notices = data.stringList("Notices");
    this.isValid = this.result.toUpperCase().startsWith("OK");
  }
}
