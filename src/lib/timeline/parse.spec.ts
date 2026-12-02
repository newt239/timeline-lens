import { describe, expect, test } from "vite-plus/test";

import {
  detectFormat,
  groupPositionFixes,
  mergeEntries,
  parsePositionFix,
  parseTimeline,
} from "#/lib/timeline/parse";

const android = {
  semanticSegments: [
    {
      endTime: "2026-11-02T09:00:00.000+09:00",
      startTime: "2026-11-02T00:00:00.000+09:00",
      visit: {
        topCandidate: {
          placeId: "home-id",
          placeLocation: { latLng: "35.6595000°, 139.7005000°" },
          semanticType: "INFERRED_HOME",
        },
      },
    },
    {
      activity: {
        distanceMeters: 7200.5,
        end: { latLng: "35.6812000°, 139.7671000°" },
        start: { latLng: "35.6595000°, 139.7005000°" },
        topCandidate: { type: "IN_TRAIN" },
      },
      endTime: "2026-11-02T09:40:00.000+09:00",
      startTime: "2026-11-02T09:00:00.000+09:00",
    },
    {
      endTime: "2026-11-02T09:40:00.000+09:00",
      startTime: "2026-11-02T09:00:00.000+09:00",
      timelinePath: [
        { point: "35.66°, 139.70°", time: "2026-11-02T09:00:00.000+09:00" },
        { point: "35.68°, 139.76°", time: "2026-11-02T09:40:00.000+09:00" },
      ],
    },
  ],
};

const ios = [
  {
    endTime: "2026-11-02T09:00:00.000+09:00",
    startTime: "2026-11-02T00:00:00.000+09:00",
    visit: {
      topCandidate: {
        placeID: "home-id",
        placeLocation: "geo:35.659500,139.700500",
        semanticType: "Home",
      },
    },
  },
  {
    activity: {
      distanceMeters: "7200.5",
      end: "geo:35.681200,139.767100",
      start: "geo:35.659500,139.700500",
      topCandidate: { type: "in train" },
    },
    endTime: "2026-11-02T09:40:00.000+09:00",
    startTime: "2026-11-02T09:00:00.000+09:00",
  },
];

const legacy = {
  timelineObjects: [
    {
      placeVisit: {
        duration: {
          endTimestamp: "2026-11-02T00:00:00Z",
          startTimestamp: "2026-11-01T15:00:00Z",
        },
        location: {
          address: "東京都",
          latitudeE7: 356_595_000,
          longitudeE7: 1_397_005_000,
          name: "自宅",
          placeId: "home-id",
          semanticType: "TYPE_HOME",
        },
      },
    },
    {
      activitySegment: {
        activityType: "IN_TRAIN",
        distance: 7200,
        duration: { endTimestampMs: "1762044000000", startTimestampMs: "1762041600000" },
        endLocation: { latitudeE7: 356_812_000, longitudeE7: 1_397_671_000 },
        startLocation: { latitudeE7: 356_595_000, longitudeE7: 1_397_005_000 },
        waypointPath: { waypoints: [{ latE7: 356_700_000, lngE7: 1_397_300_000 }] },
      },
    },
  ],
};

describe("parseTimeline", () => {
  test("Android の新形式を読み込める", () => {
    const { entries, format } = parseTimeline(android);
    expect(format).toBe("ondevice-android");
    expect(entries.map((entry) => entry.kind)).toEqual(["visit", "activity", "path"]);
    expect(entries[0]).toMatchObject({
      location: { lat: 35.6595, lng: 139.7005 },
      placeId: "home-id",
      semanticType: "HOME",
    });
    expect(entries[1]).toMatchObject({ activityType: "IN_TRAIN", distanceMeters: 7200.5 });
    expect(entries[0]?.start).toBe(Date.parse("2026-11-01T15:00:00Z"));
  });

  test("iOS の新形式を読み込め、Android と同じ結果になる", () => {
    const { entries, format } = parseTimeline(ios);
    expect(format).toBe("ondevice-ios");
    expect(entries[0]).toMatchObject({ placeId: "home-id", semanticType: "HOME" });
    expect(entries[1]).toMatchObject({ activityType: "IN_TRAIN", distanceMeters: 7200.5 });
  });

  test("Takeout の旧形式を読み込める", () => {
    const { entries, format } = parseTimeline(legacy);
    expect(format).toBe("legacy");
    expect(entries[0]).toMatchObject({
      address: "東京都",
      location: { lat: 35.6595, lng: 139.7005 },
      name: "自宅",
      semanticType: "HOME",
    });
    expect(entries[1]).toMatchObject({
      activityType: "IN_TRAIN",
      distanceMeters: 7200,
      path: [{ lat: 35.67, lng: 139.73 }],
      start: 1_762_041_600_000,
    });
  });

  test("対応していない形式はエラーにする", () => {
    expect(detectFormat({ locations: [] })).toBeUndefined();
    expect(() => parseTimeline({ locations: [] })).toThrow("対応していない形式です");
  });
});

test("mergeEntries は重複を除いて時刻順に並べる", () => {
  const { entries } = parseTimeline(android);
  const merged = mergeEntries(entries.toReversed(), entries);
  expect(merged).toHaveLength(entries.length);
  expect(merged.map((entry) => entry.start)).toEqual(
    entries.map((entry) => entry.start).toSorted((a, b) => a - b),
  );
});

test("rawSignals の位置は誤差の大きい点を除き、時間の空いたところで区切る", () => {
  const fix = (time: string, accuracyMeters: number) =>
    parsePositionFix({
      position: { LatLng: "35.0°, 139.0°", accuracyMeters, timestamp: time },
    });
  const fixes = [
    fix("2026-01-01T00:00:00Z", 10),
    fix("2026-01-01T00:01:00Z", 500),
    fix("2026-01-01T00:02:00Z", 10),
    fix("2026-01-01T01:00:00Z", 10),
    fix("2026-01-01T01:01:00Z", 10),
  ].filter((value) => value !== undefined);
  expect(fixes).toHaveLength(4);
  const paths = groupPositionFixes(fixes);
  expect(paths.map((path) => path.points.length)).toStrictEqual([2, 2]);
});
