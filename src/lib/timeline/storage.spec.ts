import "fake-indexeddb/auto";
import { expect, test } from "vite-plus/test";

import {
  clearStoredDataset,
  loadStoredSource,
  memorySource,
  saveDataset,
} from "#/lib/timeline/storage";

import type { RawRecord, TimelineEntry } from "#/lib/timeline/types";

const day = (key: string, hours = 0) => {
  const [year = 0, month = 1, date = 1] = key.split("-").map(Number);
  return new Date(year, month - 1, date, hours).getTime();
};

const entries: TimelineEntry[] = [
  {
    end: day("2026-11-02", 10),
    kind: "visit",
    location: { lat: 35.68, lng: 139.76 },
    semanticType: "OTHER",
    start: day("2026-11-02", 9),
  },
  {
    activityType: "WALKING",
    distanceMeters: 500,
    end: day("2026-11-03", 9),
    from: { lat: 35.68, lng: 139.76 },
    kind: "activity",
    path: [],
    start: day("2026-11-03", 8),
    to: { lat: 35.69, lng: 139.77 },
  },
  {
    end: day("2026-11-05", 9),
    kind: "path",
    points: [{ lat: 35.7, lng: 139.8 }],
    start: day("2026-11-05", 8),
    times: [day("2026-11-05", 8)],
  },
];

const record = (start: number, end: number): RawRecord => ({
  data: { start },
  end,
  group: "semanticSegments",
  start,
});

const records = [
  record(day("2026-11-01", 20), day("2026-11-03", 1)),
  record(day("2026-11-04", 9), day("2026-11-04", 10)),
];

test("種類ごとに保存し、期間で絞り込んで読み出す", async () => {
  expect(await loadStoredSource()).toBeUndefined();

  await saveDataset({ entries, records });
  const source = await loadStoredSource();
  if (!source) {
    throw new Error("保存したデータがありません");
  }
  expect(source.fullRange).toStrictEqual({ from: "2026-11-02", to: "2026-11-05" });
  const result = await source.query({ from: "2026-11-02", to: "2026-11-03" });
  expect(result?.entries.map((entry) => entry.kind)).toStrictEqual(["visit", "activity"]);
  expect(result?.records).toStrictEqual([records[0]]);

  const all = await source.query(source.fullRange);
  expect(all?.entries).toStrictEqual(entries);

  await clearStoredDataset();
  expect(await loadStoredSource()).toBeUndefined();
});

test("メモリ上のデータも同じ条件で絞り込む", async () => {
  const source = memorySource({ entries, records });
  expect(source.fullRange).toStrictEqual({ from: "2026-11-02", to: "2026-11-05" });
  const result = await source.query({ from: "2026-11-02", to: "2026-11-03" });
  expect(result?.entries.map((entry) => entry.kind)).toStrictEqual(["visit", "activity"]);
  expect(result?.records).toStrictEqual([records[0]]);
  expect(source.query({ from: "2026-11-02", to: "2026-11-03" })).toBe(
    source.query({ from: "2026-11-02", to: "2026-11-03" }),
  );
});
