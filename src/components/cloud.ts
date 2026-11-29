/**
 * OxiMailing cloud: files, folders and campaigns of the OxiMailing software.
 *
 * @module
 */

import { Data } from "../internal/data.ts";
import { type BinaryContent, toBytes } from "../internal/encoding.ts";
import type { Parameters } from "../internal/transport.ts";
import { CloudFile, CloudSpace } from "../objects/cloud.ts";
import { Component } from "./component.ts";

/** Content to upload: bytes, a string (encoded in UTF-8), or a Blob / File. */
export type UploadContent = BinaryContent | Blob;

/** Options of the listings of the cloud. */
export interface ListingOptions {
  /** Also list the subfolders (default true). */
  recursive?: boolean | undefined;
}

/** Options of the operations that may replace an existing entry. */
export interface OverwriteOptions {
  /** Replace an entry of the same name (default false). */
  overwrite?: boolean | undefined;
}

/** The Cloud of the API expects the strings "true" / "false". */
function bool(value: boolean): string {
  return value ? "true" : "false";
}

/** "" = root: not sent. */
function folder(path: string): string | undefined {
  return path === "" ? undefined : path;
}

/**
 * OxiMailing cloud: files used in your messages (images, documents...), with a public URL, and campaigns
 * of the OxiMailing software (".oximailing" and former ".emailing" files).
 *
 * `path` is the folder ("" or "/" = root, "/images/2026" = subfolder).
 *
 * @see https://api.oximailing.com/doc/#/cloud
 */
export class CloudAPI extends Component {
  /**
   * Gets the usage of your cloud storage (MB).
   *
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/get_cloud_space
   */
  async getSpace(): Promise<CloudSpace> {
    return new CloudSpace(await this.http.json("GET", "/cloud/space"));
  }

  // --- Files

  /**
   * Lists the files of a folder.
   *
   * @param path    Folder ("" = root).
   * @param options `recursive`: also list the files of the subfolders (default true).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/get_cloud_files
   */
  async listFiles(path = "", options: ListingOptions = {}): Promise<CloudFile[]> {
    return await this.#listing("/cloud/files", path, options);
  }

  /**
   * Downloads a file.
   *
   * @param fileName Name of the file.
   * @param path     Folder of the file ("" = root).
   * @returns Raw content of the file.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/get_cloud_file
   */
  async downloadFile(fileName: string, path = ""): Promise<Uint8Array> {
    return await this.http.bytes("GET", "/cloud/file", { query: { filename: fileName, path: folder(path) } });
  }

  /**
   * Uploads a file.
   *
   * ```ts
   * // Node
   * await client.cloudAPI.uploadFile(await readFile("banner.png"), "banner.png", "/newsletters");
   * // Deno
   * await client.cloudAPI.uploadFile(await Deno.readFile("banner.png"), "banner.png");
   * ```
   *
   * @param content  Content: bytes (Uint8Array, Node Buffer, ArrayBuffer), a string, or a Blob / File.
   * @param fileName Name on the cloud (e.g. "logo.png").
   * @param path     Destination folder ("" = root).
   * @param options  `overwrite`: replace a file of the same name.
   * @returns The uploaded file (with its public URL in `http`).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/post_cloud_file
   */
  async uploadFile(content: UploadContent, fileName: string, path = "", options: OverwriteOptions = {}): Promise<CloudFile> {
    return await this.#upload("/cloud/file", content, fileName, path, options.overwrite ?? false);
  }

  /**
   * Renames a file.
   *
   * @param fileName Current name.
   * @param newName  New name.
   * @param path     Folder of the file ("" = root).
   * @param options  `overwrite`: replace a file named `newName`.
   * @returns The renamed file.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/post_cloud_file_rename
   */
  async renameFile(fileName: string, newName: string, path = "", options: OverwriteOptions = {}): Promise<CloudFile> {
    const json = await this.http.json("POST", "/cloud/file/rename", {
      form: { filename: fileName, newname: newName, path: folder(path), overwrite: bool(options.overwrite ?? false) },
    });
    return new CloudFile(json);
  }

  /**
   * Deletes a file.
   *
   * @param fileName Name of the file.
   * @param path     Folder of the file ("" = root).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/delete_cloud_file
   */
  async deleteFile(fileName: string, path = ""): Promise<void> {
    await this.http.json("DELETE", "/cloud/file", { query: { filename: fileName, path: folder(path) } });
  }

  // --- Folders

  /**
   * Lists the folders of the files.
   *
   * @param path    Parent folder ("" = root).
   * @param options `recursive`: also list the subfolders (default true).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/get_cloud_folders
   */
  async listFolders(path = "", options: ListingOptions = {}): Promise<CloudFile[]> {
    return await this.#listing("/cloud/folders", path, options);
  }

  /**
   * Creates a folder.
   *
   * @param folderName Name of the new folder.
   * @param path       Parent folder ("" = root).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/post_cloud_folders
   */
  async createFolder(folderName: string, path = ""): Promise<void> {
    await this.http.json("POST", "/cloud/folders", { form: { foldername: folderName, path: folder(path) } });
  }

  /**
   * Renames a folder.
   *
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/post_cloud_folders_rename
   */
  async renameFolder(folderName: string, newName: string, path = ""): Promise<void> {
    await this.http.json("POST", "/cloud/folders/rename", { form: { foldername: folderName, newname: newName, path: folder(path) } });
  }

  /**
   * Deletes a folder.
   *
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/delete_cloud_folders
   */
  async deleteFolder(folderName: string, path = ""): Promise<void> {
    await this.http.json("DELETE", "/cloud/folders", { query: { foldername: folderName, path: folder(path) } });
  }

  // --- Campaigns of the OxiMailing software

  /**
   * Lists the campaigns of the OxiMailing software stored on the cloud.
   *
   * @param path    Folder ("" = root).
   * @param options `recursive`: also list the campaigns of the subfolders (default true).
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/get_cloud_campaigns
   */
  async listCampaigns(path = "", options: ListingOptions = {}): Promise<CloudFile[]> {
    return await this.#listing("/cloud/campaigns", path, options);
  }

  /**
   * Downloads a campaign file.
   *
   * @returns Raw content of the file.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/get_cloud_campaign
   */
  async downloadCampaign(fileName: string, path = ""): Promise<Uint8Array> {
    return await this.http.bytes("GET", "/cloud/campaign", { query: { filename: fileName, path: folder(path) } });
  }

  /**
   * Uploads a campaign file. Its name must end with ".oximailing" (or ".emailing", former software).
   *
   * @param content  Content of the file.
   * @param fileName Name on the cloud.
   * @param path     Destination folder ("" = root).
   * @param options  `overwrite`: replace a campaign of the same name.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/post_cloud_campaign
   */
  async uploadCampaign(content: UploadContent, fileName: string, path = "", options: OverwriteOptions = {}): Promise<CloudFile> {
    return await this.#upload("/cloud/campaign", content, fileName, path, options.overwrite ?? false);
  }

  /**
   * Renames a campaign (the new name must keep the extension of the file).
   *
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/post_cloud_campaign_rename
   */
  async renameCampaign(fileName: string, newName: string, path = "", options: OverwriteOptions = {}): Promise<CloudFile> {
    const json = await this.http.json("POST", "/cloud/campaign/rename", {
      form: { filename: fileName, newname: newName, path: folder(path), overwrite: bool(options.overwrite ?? false) },
    });
    return new CloudFile(json);
  }

  /**
   * Moves a campaign to another folder.
   *
   * @param fileName   Name of the campaign.
   * @param targetPath Destination folder.
   * @param path       Current folder ("" = root).
   * @param options    `overwrite`: replace a campaign of the same name in the destination.
   * @returns The moved campaign.
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/post_cloud_campaign_move
   */
  async moveCampaign(fileName: string, targetPath: string, path = "", options: OverwriteOptions = {}): Promise<CloudFile> {
    const json = await this.http.json("POST", "/cloud/campaign/move", {
      form: { filename: fileName, target: targetPath, path: folder(path), overwrite: bool(options.overwrite ?? false) },
    });
    return new CloudFile(json);
  }

  /**
   * Deletes a campaign.
   *
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/delete_cloud_campaign
   */
  async deleteCampaign(fileName: string, path = ""): Promise<void> {
    await this.http.json("DELETE", "/cloud/campaign", { query: { filename: fileName, path: folder(path) } });
  }

  /**
   * Lists the folders of the campaigns.
   *
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/get_cloud_campaignsfolders
   */
  async listCampaignFolders(path = "", options: ListingOptions = {}): Promise<CloudFile[]> {
    return await this.#listing("/cloud/campaignsfolders", path, options);
  }

  /**
   * Creates a folder of campaigns.
   *
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/post_cloud_campaignsfolders
   */
  async createCampaignFolder(folderName: string, path = ""): Promise<void> {
    await this.http.json("POST", "/cloud/campaignsfolders", { form: { foldername: folderName, path: folder(path) } });
  }

  /**
   * Renames a folder of campaigns.
   *
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/post_cloud_campaignsfolders_rename
   */
  async renameCampaignFolder(folderName: string, newName: string, path = ""): Promise<void> {
    await this.http.json("POST", "/cloud/campaignsfolders/rename", {
      form: { foldername: folderName, newname: newName, path: folder(path) },
    });
  }

  /**
   * Deletes a folder of campaigns.
   *
   * @throws {OxiMailingError}
   * @see https://api.oximailing.com/doc/#/cloud/delete_cloud_campaignsfolders
   */
  async deleteCampaignFolder(folderName: string, path = ""): Promise<void> {
    await this.http.json("DELETE", "/cloud/campaignsfolders", { query: { foldername: folderName, path: folder(path) } });
  }

  async #listing(route: string, path: string, options: ListingOptions): Promise<CloudFile[]> {
    const query: Parameters = { path: folder(path), recursive: bool(options.recursive ?? true) };
    const json = await this.http.json("GET", route, { query });
    return Data.listOf(json).map((d) => new CloudFile(d.toObject()));
  }

  async #upload(route: string, content: UploadContent, fileName: string, path: string, overwrite: boolean): Promise<CloudFile> {
    const blob = content instanceof Blob ? content : new Blob([toBytes(content) as Uint8Array<ArrayBuffer>]);
    const form = new FormData();
    form.append("file", blob, fileName);
    form.append("overwrite", bool(overwrite));
    const target = folder(path);
    if (target !== undefined) form.append("path", target);
    return new CloudFile(await this.http.json("POST", route, { multipart: form }));
  }
}
