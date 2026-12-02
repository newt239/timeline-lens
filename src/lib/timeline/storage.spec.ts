import "fake-indexeddb/auto";
import { expect, test } from "vite-plus/test";

import { clearStoredEntries, loadStoredEntries, saveEntries } from "#/lib/timeline/storage";

import type { TimelineEntry } from "#/lib/timeline/types";

const entries: TimelineEntry[] = [
  {
    end: 2000,
    kind: "visit",
    location: { lat: 35.68, lng: 139.76 },
    semanticType: "OTHER",
    start: 1000,
  },
];

test("保存した記録を読み出し、消去すると空になる", async () => {
  expect(await loadStoredEntries()).toBeUndefined();

  await saveEntries(entries);
  expect(await loadStoredEntries()).toEqual(entries);

  await clearStoredEntries();
  expect(await loadStoredEntries()).toBeUndefined();
});
