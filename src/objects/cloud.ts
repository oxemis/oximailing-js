/**
 * Files, folders and campaigns of the OxiMailing cloud.
 *
 * @module
 */

import { Data } from "../internal/data.ts";
import { parisWallTime } from "../internal/dates.ts";
import { ApiObject } from "./base.ts";

/** Types of the entries of the cloud ({@link CloudFile.type}). */
export const CloudFileType = {
  FILE: "file",
  DIR: "dir",
  CAMPAIGN: "campaign",
} as const;

/** One of the {@link CloudFileType} values. */
export type CloudFileType = (typeof CloudFileType)[keyof typeof CloudFileType];

/** Reads "YYYYMMDDhhmmss" (Paris time). */
function modifiedAt(modify: string): Date | null {
  const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/.exec(modify);
  if (match === null) return null;
  const [, y, mo, d, h, mi, s] = match.map(Number) as [number, number, number, number, number, number, number];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return parisWallTime(y, mo, d, h, mi, s);
}

/**
 * A file, a folder or a campaign stored on the OxiMailing cloud.
 *
 * @see https://api.oximailing.com/doc/#/cloud/get_cloud_files
 */
export class CloudFile extends ApiObject {
  /** Name of the file or folder. */
  readonly name: string;
  /** Folder containing the file. */
  readonly path: string;
  /** Size in bytes. */
  readonly size: number;
  /** One of the {@link CloudFileType} values: "file", "dir" or "campaign". */
  readonly type: string;
  /** Public URL of the file, to use in your messages (null if not available). */
  readonly http: string | null;
  /** Last modification as sent by the API ("YYYYMMDDhhmmss", Paris time). */
  readonly modify: string;
  /** True for a folder. */
  readonly isFolder: boolean;
  /** Last modification (null if unknown). */
  readonly modifiedAt: Date | null;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.name = data.string("name");
    this.path = data.string("path");
    this.size = data.int("size");
    this.type = data.string("type");
    this.http = data.nullableString("http");
    this.modify = data.string("modify");
    this.isFolder = this.type === CloudFileType.DIR;
    this.modifiedAt = modifiedAt(this.modify);
  }
}

/**
 * Usage of your OxiMailing cloud storage, in MB.
 *
 * @see https://api.oximailing.com/doc/#/cloud/get_cloud_space
 */
export class CloudSpace extends ApiObject {
  /** Storage allowed for the account (MB). */
  readonly max: number;
  /** Space used by files (images, attachments...), in MB. */
  readonly usedForFiles: number;
  /** Space used by campaigns of the OxiMailing software, in MB. */
  readonly usedForCampaigns: number;
  /** Remaining space (MB). */
  readonly available: number;

  constructor(raw: unknown = {}) {
    super(raw);
    const data = Data.of(raw);
    this.max = data.float("max");
    this.usedForFiles = data.float("used_for_files");
    this.usedForCampaigns = data.float("used_for_campaigns");
    this.available = data.float("available");
  }
}
