import "fake-indexeddb/auto";
import { expect, test } from "vite-plus/test";

import { buildDays } from "#/lib/timeline/stats";
import {
  clearStoredDataset,
  loadStoredSource,
  memorySource,
  migrateStoredDataset,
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

const prepared = { days: buildDays(entries), entries, records };

const noMigration = async () => {
  throw new Error("移行は不要のはず");
};

test("種類ごとに保存し、期間で絞り込んで読み出す", async () => {
  expect(await loadStoredSource(noMigration)).toBeUndefined();

  await saveDataset(prepared);
  const source = await loadStoredSource(noMigration);
  if (!source) {
    throw new Error("保存したデータがありません");
  }
  expect(source.fullRange).toStrictEqual({ from: "2026-11-02", to: "2026-11-05" });
  const range = { from: "2026-11-02", to: "2026-11-03" };
  expect((await source.entries(range))?.map((entry) => entry.kind)).toStrictEqual([
    "visit",
    "activity",
  ]);
  expect(await source.records(range)).toStrictEqual([records[0]]);
  expect((await source.days(range))?.map((day) => day.key)).toStrictEqual([
    "2026-11-02",
    "2026-11-03",
  ]);

  expect(await source.entries(source.fullRange)).toStrictEqual(entries);

  await clearStoredDataset();
  expect(await loadStoredSource(noMigration)).toBeUndefined();
});

test("以前の形式で保存したデータは補正と日ごとの集計を作り直す", async () => {
  await saveDataset(prepared);
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("timeline-lens");
    request.addEventListener("success", () => {
      const database = request.result;
      const transaction = database.transaction(["meta", "days"], "readwrite");
      transaction.objectStore("days").clear();
      transaction
        .objectStore("meta")
        .put(
          { fullRange: { from: "2026-11-02", to: "2026-11-05" }, maxRecordSpanMs: 0 },
          "dataset",
        );
      transaction.addEventListener("complete", () => {
        database.close();
        resolve();
      });
      transaction.addEventListener("error", () => {
        reject(transaction.error ?? new Error("書き込めませんでした"));
      });
    });
  });

  let migrated = 0;
  const source = await loadStoredSource(async () => {
    migrated += 1;
    await migrateStoredDataset();
  });
  expect(migrated).toBe(1);
  expect((await source?.days(source.fullRange))?.length).toBe(2);
  expect(await loadStoredSource(noMigration)).toBeDefined();

  await clearStoredDataset();
});

test("メモリ上のデータも同じ条件で絞り込む", async () => {
  const source = memorySource(prepared);
  expect(source.fullRange).toStrictEqual({ from: "2026-11-02", to: "2026-11-05" });
  const range = { from: "2026-11-02", to: "2026-11-03" };
  expect((await source.entries(range))?.map((entry) => entry.kind)).toStrictEqual([
    "visit",
    "activity",
  ]);
  expect(await source.records(range)).toStrictEqual([records[0]]);
  expect((await source.days(range))?.length).toBe(2);
  expect(source.entries(range)).toBe(source.entries(range));
});
