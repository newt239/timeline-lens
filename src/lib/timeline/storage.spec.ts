import "fake-indexeddb/auto";
import { expect, test } from "vite-plus/test";

import { clearStoredDataset, loadStoredDataset, saveDataset } from "#/lib/timeline/storage";

import type { RawRecord, TimelineEntry } from "#/lib/timeline/types";

const entries: TimelineEntry[] = [
  {
    end: 2000,
    kind: "visit",
    location: { lat: 35.68, lng: 139.76 },
    semanticType: "OTHER",
    start: 1000,
  },
];

const records: RawRecord[] = [
  {
    data: { startTime: "2026-11-02T09:00:00Z" },
    end: 2000,
    group: "semanticSegments",
    start: 1000,
  },
];

test("保存した記録と元データを読み出し、消去すると空になる", async () => {
  expect(await loadStoredDataset()).toBeUndefined();

  await saveDataset({ entries, records });
  expect(await loadStoredDataset()).toEqual({ entries, records });

  await clearStoredDataset();
  expect(await loadStoredDataset()).toBeUndefined();
});
