import { expect, test } from "vite-plus/test";

import {
  buildRawExport,
  collectKeyPaths,
  filterRecords,
  renderRawExport,
} from "#/lib/timeline/raw-export";

import type { RawRecord } from "#/lib/timeline/types";

const at = (iso: string) => Date.parse(iso);

const segmentData = {
  endTime: "2026-11-02T10:00:00.000+09:00",
  startTime: "2026-11-02T09:00:00.000+09:00",
  timelinePath: [
    { point: "35.6812345°, 139.7671234°", time: "2026-11-02T09:00:00.000+09:00" },
    { point: "35.6900001°, 139.7000002°", time: "2026-11-02T09:30:00.000+09:00" },
  ],
};

const segment: RawRecord = {
  data: segmentData,
  end: at("2026-11-02T10:00:00+09:00"),
  group: "semanticSegments",
  start: at("2026-11-02T09:00:00+09:00"),
};

const signalData = {
  position: { LatLng: "35.1°, 139.1°", timestamp: "2026-11-02T09:10:00.000+09:00" },
  wifiScan: { deliveryTime: "x" },
};

const signal: RawRecord = {
  data: signalData,
  end: at("2026-11-02T09:10:00+09:00"),
  group: "rawSignals",
  start: at("2026-11-02T09:10:00+09:00"),
};

const outside: RawRecord = {
  ...segment,
  end: at("2026-11-05T10:00:00+09:00"),
  start: at("2026-11-05T09:00:00+09:00"),
};

test("期間に重なるレコードだけを残す", () => {
  expect(
    filterRecords([segment, signal, outside], { from: "2026-11-02", to: "2026-11-02" }),
  ).toEqual([segment, signal]);
});

test("元の構造のまま出力し、値は丸めない", () => {
  const value = buildRawExport([segment, signal], new Set());
  expect(value).toEqual({ rawSignals: [signal.data], semanticSegments: [segment.data] });
  expect(renderRawExport(value, false)).toContain("35.6812345°, 139.7671234°");
});

test("キーの一覧を作り、指定したキーを除外する", () => {
  expect(collectKeyPaths([segment, signal])).toEqual([
    "rawSignals",
    "rawSignals.position",
    "rawSignals.position.LatLng",
    "rawSignals.position.timestamp",
    "rawSignals.wifiScan",
    "rawSignals.wifiScan.deliveryTime",
    "semanticSegments",
    "semanticSegments.endTime",
    "semanticSegments.startTime",
    "semanticSegments.timelinePath",
    "semanticSegments.timelinePath.point",
    "semanticSegments.timelinePath.time",
  ]);

  const value = buildRawExport(
    [segment, signal],
    new Set(["rawSignals.wifiScan", "semanticSegments.timelinePath.time"]),
  );
  expect(value).toEqual({
    rawSignals: [{ position: signalData.position }],
    semanticSegments: [
      {
        endTime: segmentData.endTime,
        startTime: segmentData.startTime,
        timelinePath: [
          { point: "35.6812345°, 139.7671234°" },
          { point: "35.6900001°, 139.7000002°" },
        ],
      },
    ],
  });
});

test("グループごと除外でき、iOS の配列は配列のまま出す", () => {
  expect(buildRawExport([segment, signal], new Set(["rawSignals"]))).toEqual({
    semanticSegments: [segment.data],
  });
  const ios: RawRecord = { ...segment, group: "root" };
  expect(buildRawExport([ios], new Set())).toEqual([segment.data]);
});
