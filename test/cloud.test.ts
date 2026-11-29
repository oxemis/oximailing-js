import assert from "node:assert/strict";
import { test } from "node:test";
import { CloudFileType } from "../src/index.ts";
import { assertRoute, form, makeClient, query } from "./helpers.ts";

function file(name: string, type = "file"): Record<string, unknown> {
  return { name, modify: "20261129102022", size: 20, type, http: `https://files.example.com/${name}`, path: "/images" };
}

test("space", async () => {
  const { api, client } = makeClient();
  api.json({ max: 500, used_for_files: 12.5, used_for_campaigns: "2", available: 485.5 });
  const space = await client.cloudAPI.getSpace();
  assertRoute(api.last, "GET", "/cloud/space");
  assert.equal(space.max, 500);
  assert.equal(space.usedForFiles, 12.5);
  assert.equal(space.usedForCampaigns, 2);
  assert.equal(space.available, 485.5);
});

test("listings send the strings true / false", async () => {
  const { api, client } = makeClient();
  api.json([file("logo.png")]);
  const files = await client.cloudAPI.listFiles("/images", { recursive: false });
  assertRoute(api.last, "GET", "/cloud/files");
  assert.deepEqual(query(api.last), { path: "/images", recursive: "false" });
  assert.equal(files[0]?.name, "logo.png");
  assert.equal(files[0]?.path, "/images");
  assert.equal(files[0]?.size, 20);
  assert.equal(files[0]?.http, "https://files.example.com/logo.png");
  assert.equal(files[0]?.isFolder, false);
  // "YYYYMMDDhhmmss", Paris time
  assert.equal(files[0]?.modifiedAt?.toISOString(), "2026-11-29T09:20:22.000Z");

  api.json([file("images", CloudFileType.DIR)]);
  const folders = await client.cloudAPI.listFolders();
  assertRoute(api.last, "GET", "/cloud/folders");
  assert.deepEqual(query(api.last), { recursive: "true" });
  assert.equal(folders[0]?.isFolder, true);

  api.json([file("offer.oximailing", CloudFileType.CAMPAIGN)]);
  const campaigns = await client.cloudAPI.listCampaigns("", { recursive: false });
  assertRoute(api.last, "GET", "/cloud/campaigns");
  assert.deepEqual(query(api.last), { recursive: "false" });
  assert.equal(campaigns[0]?.type, "campaign");

  api.json([]);
  assert.deepEqual(await client.cloudAPI.listCampaignFolders(), []);
  assertRoute(api.last, "GET", "/cloud/campaignsfolders");
});

test("downloads are binary", async () => {
  const { api, client } = makeClient();
  const binary = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01, 0xff]);
  api.raw(binary, 200, { "Content-Type": "application/octet-stream" });
  const content = await client.cloudAPI.downloadFile("logo.png", "/images");
  assert.ok(content instanceof Uint8Array);
  assert.deepEqual(content, binary);
  assertRoute(api.last, "GET", "/cloud/file");
  assert.deepEqual(query(api.last), { filename: "logo.png", path: "/images" });
  assert.equal(api.last.headers.get("Accept"), "*/*");

  api.raw("campaign", 200);
  assert.equal(new TextDecoder().decode(await client.cloudAPI.downloadCampaign("offer.oximailing")), "campaign");
  assertRoute(api.last, "GET", "/cloud/campaign");
  assert.deepEqual(query(api.last), { filename: "offer.oximailing" });
});

test("uploads are multipart", async () => {
  const { api, client } = makeClient();
  api.json(file("logo.png"));
  const uploaded = await client.cloudAPI.uploadFile(new Uint8Array([0x89, 0x50, 0x00]), "logo.png", "/images", { overwrite: true });
  const request = api.last;
  assertRoute(request, "POST", "/cloud/file");
  assert.match(request.headers.get("Content-Type") ?? "", /^multipart\/form-data; boundary=/);
  const parts = await request.clone().formData();
  const part = parts.get("file");
  assert.ok(part instanceof Blob);
  assert.equal((part as File).name, "logo.png");
  assert.deepEqual(new Uint8Array(await part.arrayBuffer()), new Uint8Array([0x89, 0x50, 0x00]));
  assert.equal(parts.get("overwrite"), "true");
  assert.equal(parts.get("path"), "/images");
  assert.equal(uploaded.http, "https://files.example.com/logo.png");

  api.json(file("offer.oximailing", CloudFileType.CAMPAIGN));
  await client.cloudAPI.uploadCampaign(new Blob(["campaign data"]), "offer.oximailing");
  const campaign = await api.last.clone().formData();
  assertRoute(api.last, "POST", "/cloud/campaign");
  assert.equal(campaign.get("overwrite"), "false");
  assert.equal(campaign.has("path"), false);
  assert.equal(await (campaign.get("file") as Blob).text(), "campaign data");

  api.json(file("note.txt"));
  await client.cloudAPI.uploadFile("texte é", "note.txt");
  assert.equal(await ((await api.last.clone().formData()).get("file") as Blob).text(), "texte é");
});

test("rename, move, delete", async () => {
  const { api, client } = makeClient();
  api.json(file("new.png"));
  const renamed = await client.cloudAPI.renameFile("old.png", "new.png", "/images", { overwrite: true });
  assertRoute(api.last, "POST", "/cloud/file/rename");
  assert.deepEqual(await form(api.last), { filename: "old.png", newname: "new.png", path: "/images", overwrite: "true" });
  assert.equal(renamed.name, "new.png");

  api.json(file("offer.oximailing", CloudFileType.CAMPAIGN));
  await client.cloudAPI.moveCampaign("offer.oximailing", "/archive");
  assertRoute(api.last, "POST", "/cloud/campaign/move");
  assert.deepEqual(await form(api.last), { filename: "offer.oximailing", target: "/archive", overwrite: "false" });

  api.json(file("b.oximailing", CloudFileType.CAMPAIGN));
  await client.cloudAPI.renameCampaign("a.oximailing", "b.oximailing");
  assertRoute(api.last, "POST", "/cloud/campaign/rename");
  assert.deepEqual(await form(api.last), { filename: "a.oximailing", newname: "b.oximailing", overwrite: "false" });

  api.ok();
  await client.cloudAPI.deleteFile("new.png", "/images");
  assertRoute(api.last, "DELETE", "/cloud/file");
  assert.deepEqual(query(api.last), { filename: "new.png", path: "/images" });

  api.ok();
  await client.cloudAPI.deleteCampaign("b.oximailing");
  assertRoute(api.last, "DELETE", "/cloud/campaign");
  assert.deepEqual(query(api.last), { filename: "b.oximailing" });
});

test("folders of files and of campaigns", async () => {
  const { api, client } = makeClient();
  api.ok();
  await client.cloudAPI.createFolder("2026", "/images");
  assertRoute(api.last, "POST", "/cloud/folders");
  assert.deepEqual(await form(api.last), { foldername: "2026", path: "/images" });

  api.ok();
  await client.cloudAPI.renameFolder("2026", "2027");
  assertRoute(api.last, "POST", "/cloud/folders/rename");
  assert.deepEqual(await form(api.last), { foldername: "2026", newname: "2027" });

  api.ok();
  await client.cloudAPI.deleteFolder("2027", "/images");
  assertRoute(api.last, "DELETE", "/cloud/folders");
  assert.deepEqual(query(api.last), { foldername: "2027", path: "/images" });

  api.ok();
  await client.cloudAPI.createCampaignFolder("Archive");
  assertRoute(api.last, "POST", "/cloud/campaignsfolders");
  assert.deepEqual(await form(api.last), { foldername: "Archive" });

  api.ok();
  await client.cloudAPI.renameCampaignFolder("Archive", "Old");
  assertRoute(api.last, "POST", "/cloud/campaignsfolders/rename");
  assert.deepEqual(await form(api.last), { foldername: "Archive", newname: "Old" });

  api.ok();
  await client.cloudAPI.deleteCampaignFolder("Old");
  assertRoute(api.last, "DELETE", "/cloud/campaignsfolders");
  assert.deepEqual(query(api.last), { foldername: "Old" });
});
