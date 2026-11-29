/**
 * Domains of the account.
 *
 * @module
 */

import { Data } from "../internal/data.ts";
import { Domain, DomainSpfCheck, ReservedDomain } from "../objects/domains.ts";
import type { Language } from "./account.ts";
import { Component } from "./component.ts";

/** Methods of customization of the tracking links ({@link DomainsAPI.setTrackingByDns}, {@link DomainsAPI.setTrackingByFiles}). */
export const TrackingMethod = {
  /** Tracking links on a subdomain of yours, with a CNAME record (HTTPS managed by OxiMailing). */
  DNS: "dns",
  /** Tracking links served by redirection scripts uploaded on your website. */
  FILES: "files",
} as const;

/** One of the {@link TrackingMethod} values. */
export type TrackingMethod = (typeof TrackingMethod)[keyof typeof TrackingMethod];

/** Options of {@link DomainsAPI.setTrackingByFiles}. */
export interface TrackingByFilesOptions {
  /** Path of the opens script, starting with "/" (e.g. "/o.php"). */
  openPath: string;
  /** Path of the clicks script (e.g. "/c.php"). */
  clickPath: string;
  /** Path of the unsubscriptions script (e.g. "/d.php"). */
  unsubPath: string;
  /** True if your website is served over HTTPS (default false). */
  https?: boolean | undefined;
  /** Optional subdomain of your website (e.g. "www"). */
  subdomain?: string | undefined;
  /** Language of the error messages: "en" (default) or "fr". */
  lng?: Language | string | undefined;
}

/**
 * Domains of your account: authentication (SPF, DKIM, DMARC), customization of the tracking links, SPF
 * checks, and domains reserved through OxiMailing.
 *
 * @see https://api.oximailing.com/doc/#/domains
 */
export class DomainsAPI extends Component {
  /**
   * Gets the domains of your account (fully authenticated or not).
   *
   * @param lng Language of the authentication guides ({@link Domain.documentation}): "en" (default of the API) or "fr".
   * @returns The domains (empty if none).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/domains/get_domains
   */
  async getDomains(lng?: Language | string): Promise<Domain[]> {
    const json = await this.http.json("GET", "/domains", { query: { lng } });
    return Data.listOf(json).map((d) => new Domain(d.toObject()));
  }

  /**
   * Gets one domain of your account.
   *
   * @param domain The domain (e.g. "example.com").
   * @param lng    Language of the authentication guide: "en" (default) or "fr".
   * @returns The domain, or null if it is not on your account.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/domains/get_domains
   */
  async getDomain(domain: string, lng?: Language | string): Promise<Domain | null> {
    const json = await this.http.json("GET", "/domains", { query: { domain, lng } });
    if (json === null || typeof json !== "object") return null;
    // Tolerates an array of one domain.
    if (Array.isArray(json)) {
      const first = Data.listOf(json)[0];
      return first === undefined ? null : new Domain(first.toObject());
    }
    return new Domain(json);
  }

  /**
   * Adds a domain to your account and starts its authentication. Call {@link DomainsAPI.getDomain} then to
   * get the authentication guide. Generic domains (gmail.com...) can't be added: you must own the domain or
   * be its technical contact.
   *
   * @param domain The domain to add.
   * @param lng    Language of the authentication guide: "en" (default) or "fr".
   * @throws {OxiMailingError} 400 with the reason when the domain can't be added
   * @see https://api.oximailing.com/doc/#/domains/post_domains
   */
  async addDomain(domain: string, lng?: Language | string): Promise<void> {
    await this.http.json("POST", "/domains", { query: { domain, lng } });
  }

  /**
   * Removes a domain from your account.
   *
   * @param domain The domain to remove.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/domains/delete_domains
   */
  async deleteDomain(domain: string): Promise<void> {
    await this.http.json("DELETE", "/domains", { query: { domain } });
  }

  /**
   * Runs the authentication tests of a domain again (after a change of your DNS records; DNS caches may
   * delay the result).
   *
   * @param domain The domain to refresh.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/domains/get_domains_refresh
   */
  async refreshDomain(domain: string): Promise<void> {
    await this.http.json("GET", "/domains/refresh", { query: { domain } });
  }

  /**
   * Customizes the tracking links of a domain with the dns method: create a CNAME record
   * [subdomain].[domain] pointing to the server given by `authDetail.TRCK.TRCK_dns_redirectto` of the
   * domain. HTTPS is enabled by OxiMailing within minutes once the CNAME is in place. The CNAME must point
   * directly to our server (no proxy such as Cloudflare when your website sends HSTS with
   * includeSubDomains). Until the customization is valid, your emails use the default tracking links.
   *
   * @param domain    The domain (e.g. "example.com").
   * @param subdomain Subdomain of the tracking links (e.g. "stats" for stats.example.com).
   * @param lng       Language of the error messages: "en" (default) or "fr".
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/domains/put_domains_tracking
   */
  async setTrackingByDns(domain: string, subdomain: string, lng?: Language | string): Promise<void> {
    await this.http.json("PUT", "/domains/tracking", {
      query: { domain, lng },
      json: { method: TrackingMethod.DNS, subdomain },
    });
  }

  /**
   * Customizes the tracking links of a domain with the files method: upload the redirection scripts
   * (`authDetail.TRCK.TRCK_files_archives` of the domain) on your website, at the paths of your choice.
   *
   * @param domain  The domain (e.g. "example.com").
   * @param options Paths of the scripts, HTTPS, subdomain, language.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/domains/put_domains_tracking
   */
  async setTrackingByFiles(domain: string, options: TrackingByFilesOptions): Promise<void> {
    const body: Record<string, unknown> = {
      method: TrackingMethod.FILES,
      https: options.https ?? false,
      path_open: options.openPath,
      path_click: options.clickPath,
      path_unsub: options.unsubPath,
    };
    if (options.subdomain !== undefined && options.subdomain !== "") body["subdomain"] = options.subdomain;
    await this.http.json("PUT", "/domains/tracking", { query: { domain, lng: options.lng }, json: body });
  }

  /**
   * Checks the SPF record of your domains for OxiMailing (valid and including OxiMailing).
   *
   * @param domain One of your domains, or absent to check all of them.
   * @returns One check per domain.
   * @throws {OxiMailingError} 400 when the domain is not on your account
   * @see https://api.oximailing.com/doc/#/domains/get_domains_checkspf
   */
  async checkSpf(domain?: string): Promise<DomainSpfCheck[]> {
    const json = await this.http.json("GET", "/domains/checkspf", { query: { domain } });
    // Answer grouped by result: {"OK": {"example.com": {...}}, "KO": {...}}
    const result: DomainSpfCheck[] = [];
    if (json === null || typeof json !== "object") return result;
    for (const group of Object.values(json as Record<string, unknown>)) {
      if (group === null || typeof group !== "object") continue;
      for (const [domainName, check] of Object.entries(group as Record<string, unknown>)) {
        result.push(new DomainSpfCheck({ ...Data.of(check).toObject(), Domain: domainName }));
      }
    }
    return result;
  }

  /**
   * Gets the domains you reserved (bought) through OxiMailing.
   *
   * @returns The reserved domains (empty if none).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/domains/get_domains_reserved
   */
  async getReservedDomains(): Promise<ReservedDomain[]> {
    const json = await this.http.json("GET", "/domains/reserved");
    return Data.listOf(json).map((d) => new ReservedDomain(d.toObject()));
  }
}
