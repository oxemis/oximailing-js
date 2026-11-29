import assert from "node:assert/strict";
import { test } from "node:test";
import { EventType, HistorySendingSource, HistorySendingType, HistorySource, HistoryType, OxiMailingError } from "../src/index.ts";
import { assertRoute, makeClient, query, rejection } from "./helpers.ts";

test("getEvents with several types, dates in the Paris offset", async () => {
  const { api, client } = makeClient();
  api.json({
    query: { "x-startdate": "2026-11-01T00:00:00+01:00", "x-enddate": "2026-11-08T00:00:00+01:00" },
    data: [
      {
        SendingId: "42",
        EventDate: "2026-11-02 10:00:00",
        EventEmail: "jane@example.com",
        EventType: "click",
        EventInfos: { URL: "https://www.example.com", EmailingName: "Welcome" },
      },
      { SendingId: 42, EventType: "open", EventInfos: '{"EmailingName":"Welcome"}' },
    ],
  });
  const events = await client.trackingAPI.getEvents({
    type: [EventType.OPEN, EventType.CLICK],
    email: "jane@example.com",
    start: new Date("2026-10-31T23:00:00Z"),
    end: new Date("2026-11-07T23:00:00Z"),
    sendingId: 42,
    trackingAccountId: "trk2",
  });
  assertRoute(api.last, "GET", "/events");
  assert.deepEqual(query(api.last), {
    type: "open,click",
    email: "jane@example.com",
    start: "2026-11-01T00:00:00+01:00",
    end: "2026-11-08T00:00:00+01:00",
    sendingid: "42",
    trackingaccountid: "trk2",
  });
  assert.equal(events[0]?.sendingId, 42);
  assert.equal(events[0]?.eventType, EventType.CLICK);
  assert.equal(events[0]?.eventInfo["URL"], "https://www.example.com");
  assert.equal(events[0]?.eventDate?.toISOString(), "2026-11-02T09:00:00.000Z");
  assert.equal(events[1]?.eventInfo["EmailingName"], "Welcome", "EventInfos may be a JSON string");
  assert.equal(events[1]?.eventDate, null);

  api.noContent();
  assert.deepEqual(await client.trackingAPI.getEvents(), []);
  assert.deepEqual(query(api.last), { type: "all" });

  api.json({ data: [] });
  await client.trackingAPI.getEvents({ type: "unsub,complaint" });
  assert.deepEqual(query(api.last), { type: "unsub,complaint" });
});

test("reports of several sendings, and the URL of one", async () => {
  const { api, client } = makeClient();
  api.json([
    { SendingId: "1,2", ReportUrl: "https://report.example.com/?1" },
    { SendingId: 3, ReportUrl: "https://report.example.com/?3" },
  ]);
  const reports = await client.trackingAPI.getReports([1, 2, "3"], "fr");
  assertRoute(api.last, "GET", "/report");
  assert.deepEqual(query(api.last), { sendingid: "1,2,3", lng: "fr" });
  assert.deepEqual(reports[0]?.sendingIds, [1, 2]);
  assert.deepEqual(reports[1]?.sendingIds, [3]);
  assert.equal(reports[1]?.url, "https://report.example.com/?3");

  api.json([{ SendingId: "1", ReportUrl: "https://report.example.com/?1" }]);
  assert.equal(await client.trackingAPI.getReportUrl(1), "https://report.example.com/?1");
  assert.deepEqual(query(api.last), { sendingid: "1", lng: "en" });

  api.json([]);
  assert.equal(await client.trackingAPI.getReportUrl(1), "");
});

test("statistics: by sending IDs, by dates, null on 204", async () => {
  const { api, client } = makeClient();
  api.json({ NbSent: 100, NbOpeners: 40, NbClicks: 12, SendingIds: "1,2", SendingIdsNotFound: "3" });
  const stats = await client.trackingAPI.getStatistics({ sendingIds: [1, 2, 3] });
  assertRoute(api.last, "GET", "/statistics");
  assert.deepEqual(query(api.last), { sendingid: "1,2,3" });
  assert.equal(stats?.nbSent, 100);
  assert.equal(stats?.nbOpeners, 40);
  assert.equal(stats?.nbClicks, 12);
  assert.equal(stats?.nbUnsubs, 0);
  assert.deepEqual(stats?.sendingIds, [1, 2]);
  assert.deepEqual(stats?.sendingIdsNotFound, [3]);

  api.json({ NbSent: 5, "x-startdate": "2026-11-01T00:00:00+01:00", "x-enddate": "2026-11-30T00:00:00+01:00" });
  const byDates = await client.trackingAPI.getStatistics({ start: new Date("2026-10-31T23:00:00Z") });
  assert.deepEqual(query(api.last), { start: "2026-11-01T00:00:00+01:00" });
  assert.equal(byDates?.endDate?.toISOString(), "2026-11-29T23:00:00.000Z");

  api.noContent();
  assert.equal(await client.trackingAPI.getStatistics({ sendingIds: 1 }), null);
});

test("statistics need either IDs or dates (library error, nothing sent)", async () => {
  const { api, client } = makeClient();
  for (const query of [{ sendingIds: [1], start: new Date() }, {}, { sendingIds: "" }]) {
    const error = await rejection(client.trackingAPI.getStatistics(query));
    assert.ok(error instanceof OxiMailingError);
    assert.equal(error.code, 666);
    assert.equal(error.reason, "INVALID_ARGUMENT");
  }
  assert.equal(api.requests.length, 0);
});

test("statistics by sending", async () => {
  const { api, client } = makeClient();
  api.json({
    query: {},
    data: [{ SendingId: 1, CampaignId: "c1", CampaignName: "Welcome", NbSent: 10, NbRecipients: 10, NbConsenting: null, NbOpeners: 3 }],
    SendingIdsNotFound: "",
  });
  const result = await client.trackingAPI.getStatisticsBySending({ sendingIds: "1" });
  assert.deepEqual(query(api.last), { sendingid: "1", bysending: "1" });
  const sending = result?.sendings[0];
  assert.equal(sending?.campaignName, "Welcome");
  assert.equal(sending?.campaignId, "c1");
  assert.equal(sending?.nbRecipients, 10);
  assert.equal(sending?.nbConsenting, null);
  assert.equal(sending?.nbOpeners, 3);
  assert.deepEqual(result?.sendingIdsNotFound, []);
  assert.equal(result?.startDate, null);

  api.json({ query: { "x-startdate": "2026-11-01T00:00:00+01:00", "x-enddate": "2026-12-01T00:00:00+01:00" }, data: [] });
  const byDates = await client.trackingAPI.getStatisticsBySending({ start: new Date("2026-10-31T23:00:00Z"), end: new Date("2026-11-30T23:00:00Z") });
  assert.deepEqual(query(api.last), { start: "2026-11-01T00:00:00+01:00", end: "2026-12-01T00:00:00+01:00", bysending: "1" });
  assert.equal(byDates?.startDate?.toISOString(), "2026-10-31T23:00:00.000Z");

  api.noContent();
  assert.equal(await client.trackingAPI.getStatisticsBySending({ sendingIds: 1 }), null);
});

test("history of the sendings", async () => {
  const { api, client } = makeClient();
  api.json({
    query: { "x-startdate": "2026-11-01T00:00:00+01:00", "x-enddate": "2026-11-08T00:00:00+01:00" },
    data: [
      {
        SendingId: "10",
        StartDate: "2026-11-02 10:00:00",
        EndDate: "2026-11-02 10:05:00",
        TotalEmails: "100",
        Server: "srv1",
        SendingInfos: { type: "API", subject: "Hello", sender: "news@example.com", campaign: "Welcome", source: "API" },
      },
      { SendingId: "11", StartDate: "2026-11-02 11:00:00", EndDate: null, TotalEmails: "3", Server: "srv2", SendingInfos: '{"type":"SMTP"}' },
    ],
  });
  const sendings = await client.historyAPI.getSendings({ start: new Date("2026-10-31T23:00:00Z"), source: HistorySource.API });
  assertRoute(api.last, "GET", "/history");
  assert.deepEqual(query(api.last), { type: "all", start: "2026-11-01T00:00:00+01:00", source: "api" });
  assert.equal(sendings[0]?.sendingId, 10);
  assert.equal(sendings[0]?.type, HistorySendingType.API);
  assert.equal(sendings[0]?.source, HistorySendingSource.API);
  assert.equal(sendings[0]?.campaign, "Welcome");
  assert.equal(sendings[0]?.totalEmails, 100);
  assert.equal(sendings[0]?.startDate?.toISOString(), "2026-11-02T09:00:00.000Z");
  assert.equal(sendings[1]?.type, "SMTP");
  assert.equal(sendings[1]?.subject, null);
  assert.equal(sendings[1]?.endDate, null);

  api.json({ data: [] });
  await client.historyAPI.getSendings({ type: HistoryType.CAMPAIGN, sendingId: 10, end: new Date("2026-07-01T08:00:00Z") });
  assert.deepEqual(query(api.last), { type: "campaign", end: "2026-07-01T10:00:00+02:00", sendingid: "10" });

  api.noContent();
  assert.deepEqual(await client.historyAPI.getSendings(), []);
});

test("delivery logs of an address", async () => {
  const { api, client } = makeClient();
  api.json([{ SendingId: 10, Email: "jane@example.com", Date: "2026-11-02 10:00:01", Log: "to=<jane@example.com>, status=sent" }, { Email: "jane@example.com" }]);
  const logs = await client.historyAPI.getLogs("jane@example.com", { start: new Date("2026-11-01T00:00:00Z") });
  assertRoute(api.last, "GET", "/history/logs");
  assert.deepEqual(query(api.last), { email: "jane@example.com", start: "2026-11-01T01:00:00+01:00" });
  assert.equal(logs[0]?.sendingId, 10);
  assert.equal(logs[0]?.log, "to=<jane@example.com>, status=sent");
  assert.equal(logs[0]?.date?.toISOString(), "2026-11-02T09:00:01.000Z");
  assert.equal(logs[1]?.sendingId, null);
});
