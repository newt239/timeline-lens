import { expect, test } from "vite-plus/test";

import {
  buildAreaTree,
  isRecordSelected,
  locateRecords,
  toggleArea,
} from "#/features/export/area-filter";

import type { Area } from "#/lib/area/locate";
import type { RawRecord } from "#/lib/timeline/types";

const AREAS: Record<string, Area> = {
  "35.01": { code: "26100", name: "京都市", prefecture: "京都府" },
  "35.68": { code: "13101", name: "千代田区", prefecture: "東京都" },
  "35.69": { code: "13102", name: "中央区", prefecture: "東京都" },
};

const visit = (lat: number): RawRecord => ({
  data: { visit: { topCandidate: { placeLocation: { latLng: `${lat}°, 139.7°` } } } },
  end: 1,
  group: "semanticSegments",
  start: 0,
});

const activity: RawRecord = {
  data: { activity: { end: { latLng: "35.01°, 135.7°" }, start: { latLng: "35.69°, 139.7°" } } },
  end: 1,
  group: "semanticSegments",
  start: 0,
};

const signal: RawRecord = {
  data: { position: { LatLng: "35.68°, 139.7°" } },
  end: 1,
  group: "rawSignals",
  start: 1,
};

const records = [visit(35.68), visit(35.68), visit(35.69), visit(35.01), activity, signal];

const visits = locateRecords(records, ({ lat }) => AREAS[lat.toFixed(2)]);

test("滞在の場所と移動の出発地・到着地を市区町村に振り分ける", () => {
  expect(visits.map(({ areas }) => areas.map((area) => area.code))).toEqual([
    ["13101"],
    ["13101"],
    ["13102"],
    ["26100"],
    ["13102", "26100"],
  ]);
  expect(visits[4]?.record).toBe(activity);
});

test("都道府県ごとに市区町村と件数をまとめる", () => {
  expect(buildAreaTree(visits)).toEqual([
    {
      code: "13",
      count: 4,
      municipalities: [
        { code: "13101", count: 2, name: "千代田区" },
        { code: "13102", count: 2, name: "中央区" },
      ],
      name: "東京都",
    },
    {
      code: "26",
      count: 2,
      municipalities: [{ code: "26100", count: 2, name: "京都市" }],
      name: "京都府",
    },
  ]);
});

test("都道府県を選ぶとその市区町村がすべて含まれ、移動は出発地か到着地が入れば含まれる", () => {
  expect(isRecordSelected(visits[2]!, new Set(["13"]))).toBe(true);
  expect(isRecordSelected(visits[3]!, new Set(["13"]))).toBe(false);
  expect(isRecordSelected(visits[4]!, new Set(["26100"]))).toBe(true);
});

test("市区町村を選び切ると都道府県にまとめ、都道府県から外すと残りに分ける", () => {
  const tree = buildAreaTree(visits);
  const one = toggleArea([], tree, "13101", true);
  expect(one).toEqual(["13101"]);
  expect(toggleArea(one, tree, "13102", true)).toEqual(["13"]);
  expect(toggleArea(["13", "26"], tree, "13101", false)).toEqual(["26", "13102"]);
  expect(toggleArea(["13101", "26"], tree, "13", false)).toEqual(["26"]);
});
