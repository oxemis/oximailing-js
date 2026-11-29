/**
 * Account, senders and tracking accounts.
 *
 * @module
 */

import { Data } from "../internal/data.ts";
import { ApiObject } from "./base.ts";

/** Optional features announced by the API in {@link User.features}. */
export const UserFeature = {
  /** Recipients may carry their own attachments ({@link Recipient.addAttachment}). */
  RECIPIENT_ATTACHMENTS: "RecipientAttachments",
} as const;

/** One of the {@link UserFeature} values. */
export type UserFeature = (typeof UserFeature)[keyof typeof UserFeature];

function emptyToNull(value: string | null): string | null {
  return value === null || value.trim() === "" ? null : value;
}

/**
 * A tracking account. Each one has its own unsubscribe list and records its own events.
 *
 * @see https://api.oximailing.com/doc/#/tracking/get_trackingaccounts
 */
export class TrackingAccount extends ApiObject {
  /** ID of the tracking account, used in API calls (`trackingAccountId`). */
  readonly id: string;
  /** Internal caption (never shown to your recipients). */
  readonly caption: string;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.id = data.string("ID");
    this.caption = data.string("Caption");
  }
}

/**
 * Information about your OxiMailing account (answer of GET /user).
 *
 * Calendar days (`creditsValidBefore`, `subscriptionValidFrom`, `subscriptionValidBefore`,
 * `premiumValidBefore`) are "YYYY-MM-DD" strings: the last (or first) day of validity, included.
 *
 * @see https://api.oximailing.com/doc/#/user/get_user
 */
export class User extends ApiObject {
  /** Name of the company or the organization. */
  readonly companyName: string;
  /** Number of remaining pay-as-you-go credits (1 credit = 1 email). */
  readonly credits: number;
  /** Number of remaining AI credits (AI features of the OxiMailing applications). */
  readonly aiCredits: number;
  /** Last day of validity of the pay-as-you-go credits, included ("YYYY-MM-DD", null if none). */
  readonly creditsValidBefore: string | null;
  /** Maximum number of emails that can be sent per day (null if not given by the API). */
  readonly dailyLimit: number | null;
  /** Optional features of the API, to check before relying on them (see {@link UserFeature}). */
  readonly features: string[];
  /**
   * Monthly volume of the current or upcoming subscription (0 if none).
   * Check `subscriptionValidFrom` to know whether it has started.
   */
  readonly subscription: number;
  /** First day of the subscription ("YYYY-MM-DD"); null when it has already started (or when there is none). */
  readonly subscriptionValidFrom: string | null;
  /** Last day of the subscription, included ("YYYY-MM-DD", null if none). */
  readonly subscriptionValidBefore: string | null;
  /** Number of subscription credits used during the current monthly period. */
  readonly subscriptionUsedThisMonth: number;
  /** Day of the month on which the subscription credits are reset (null if no subscription). */
  readonly subscriptionRenewDay: number | null;
  /** Dedicated IP address (premium offer), null if none. */
  readonly dedicatedIp: string | null;
  /** Dedicated domain (premium offer with a dedicated server), null if none. */
  readonly dedicatedDomain: string | null;
  /** Last day of the premium option ("YYYY-MM-DD", null if none). */
  readonly premiumValidBefore: string | null;
  /** True if the SMTP access (premium) is activated. */
  readonly smtpAccessActive: boolean;
  /** SMTP server to use when the SMTP access is active (null otherwise). */
  readonly smtpAccessServer: string | null;
  /** Start of the next scheduled maintenance of our services (null if none is planned). */
  readonly scheduledMaintenanceStart: Date | null;
  /** End of the next scheduled maintenance of our services (null if none is planned). */
  readonly scheduledMaintenanceEnd: Date | null;
  /** Tracking accounts of the account. */
  readonly trackingAccounts: TrackingAccount[];

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.companyName = data.string("CompanyName");
    this.credits = data.int("Credits");
    this.aiCredits = data.int("AICredits");
    this.creditsValidBefore = data.day("CreditsValidBefore");
    this.dailyLimit = data.nullableInt("DailyLimit");
    this.features = data.stringList("Features");
    this.subscription = data.int("Subscription");
    this.subscriptionValidFrom = data.day("SubscriptionValidFrom");
    this.subscriptionValidBefore = data.day("SubscriptionValidBefore");
    this.subscriptionUsedThisMonth = data.int("SubscriptionUsedThisMonth");
    this.subscriptionRenewDay = data.nullableInt("SubscriptionRenewDay");
    this.dedicatedIp = emptyToNull(data.nullableString("DedicatedIp"));
    this.dedicatedDomain = emptyToNull(data.nullableString("DedicatedDomain"));
    this.premiumValidBefore = data.day("PremiumValidBefore");
    const smtp = data.data("SMTPAccess");
    this.smtpAccessActive = smtp.bool("Active");
    this.smtpAccessServer = this.smtpAccessActive ? emptyToNull(smtp.nullableString("Server")) : null;
    const maintenance = data.data("ScheduledMaintenance");
    this.scheduledMaintenanceStart = maintenance.instant("Start");
    this.scheduledMaintenanceEnd = maintenance.instant("End");
    this.trackingAccounts = data.dataList("TrackingAccounts").map((account) => new TrackingAccount(account.toObject()));
  }

  /** True if the API announces this feature (e.g. {@link UserFeature.RECIPIENT_ATTACHMENTS}); case-insensitive. */
  hasFeature(feature: string): boolean {
    const wanted = feature.toLowerCase();
    return this.features.some((f) => f.toLowerCase() === wanted);
  }
}

/**
 * Senders of the account (answer of GET /senders).
 *
 * @see https://api.oximailing.com/doc/#/senders/get_senders
 */
export class SenderList extends ApiObject {
  /** Addresses that can be used as sender. */
  readonly validated: string[];
  /** Addresses waiting for the click on the validation link. */
  readonly pending: string[];

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.validated = data.stringList("OK");
    this.pending = data.stringList("PENDING");
  }
}
