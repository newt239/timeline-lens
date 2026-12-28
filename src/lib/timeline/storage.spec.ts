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

const prepared = { days: buildDays(entries), entries, homeZones: [], placeShifts: [], records };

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

const downgradeStoredDataset = async () => {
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
};

test("以前の形式で保存したデータは補正と日ごとの集計を作り直す", async () => {
  await saveDataset(prepared);
  await downgradeStoredDataset();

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

test("以前の補正で除かれた点も、元の記録から作り直す", async () => {
  const start = day("2026-11-05", 8);
  const data = {
    endTime: new Date(start + 3_600_000).toISOString(),
    startTime: new Date(start).toISOString(),
    timelinePath: [0, 10].map((minutes) => ({
      point: "35.7°, 139.8°",
      time: new Date(start + minutes * 60_000).toISOString(),
    })),
  };
  await saveDataset({
    ...prepared,
    records: [{ data, end: start + 3_600_000, group: "semanticSegments", start }],
  });
  await downgradeStoredDataset();

  const source = await loadStoredSource(migrateStoredDataset);
  const restored = await source?.entries(source.fullRange);
  expect(restored).toHaveLength(1);
  expect(restored?.[0]).toMatchObject({ kind: "path", times: [start, start + 600_000] });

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

test("期間の終わりをまたぐ移動には、移動が終わるまでの軌跡を含める", async () => {
  const until = day("2026-11-04", 6);
  const overnight: TimelineEntry[] = [
    {
      activityType: "IN_FERRY",
      distanceMeters: 100_000,
      end: until,
      from: { lat: 35, lng: 139 },
      kind: "activity",
      path: [],
      start: day("2026-11-03", 22),
      to: { lat: 34, lng: 138 },
    },
    {
      end: day("2026-11-04", 8),
      kind: "path",
      points: [
        { lat: 34.5, lng: 138.5 },
        { lat: 34, lng: 137 },
      ],
      start: day("2026-11-04", 4),
      times: [day("2026-11-04", 5), day("2026-11-04", 7)],
    },
  ];
  const dataset = {
    days: buildDays(overnight),
    entries: overnight,
    homeZones: [],
    placeShifts: [],
    records: [],
  };
  const range = { from: "2026-11-03", to: "2026-11-03" };
  await saveDataset(dataset);
  const stored = await loadStoredSource(noMigration);

  for (const source of [memorySource(dataset), stored]) {
    const selected = await source?.entries(range);
    expect(selected?.map((entry) => entry.kind)).toStrictEqual(["activity", "path"]);
    expect(selected?.[1]).toMatchObject({ end: until, times: [day("2026-11-04", 5)] });
  }

  await clearStoredDataset();
});
