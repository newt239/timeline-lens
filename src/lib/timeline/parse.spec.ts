import { describe, expect, test } from "vite-plus/test";

import { createSampleTimeline } from "#/features/loader/sample";
import { createTimelineExtractor, rawRecordPlaces } from "#/lib/timeline/parse";

const extract = (json: unknown, chunkSize = Number.POSITIVE_INFINITY) => {
  const text = JSON.stringify(json);
  const extractor = createTimelineExtractor();
  for (let index = 0; index < text.length; index += chunkSize) {
    extractor.write(text.slice(index, index + chunkSize));
  }
  return extractor.end();
};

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

describe("形式ごとの読み込み", () => {
  test("Android の新形式を読み込める", () => {
    const { entries, format } = extract(android);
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
    const { entries, format } = extract(ios);
    expect(format).toBe("ondevice-ios");
    expect(entries[0]).toMatchObject({ placeId: "home-id", semanticType: "HOME" });
    expect(entries[1]).toMatchObject({ activityType: "IN_TRAIN", distanceMeters: 7200.5 });
  });

  test("Takeout の旧形式を読み込める", () => {
    const { entries, format } = extract(legacy);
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

  test("対応する配列がなければ形式は未確定のまま", () => {
    expect(extract({ locations: [{ a: 1 }] }, 4).format).toBeUndefined();
  });

  test("途中で切れた JSON はエラーにする", () => {
    const extractor = createTimelineExtractor();
    extractor.write('{"semanticSegments": [{"a": 1}');
    expect(() => extractor.end()).toThrow(SyntaxError);
  });
});

describe("分割して渡したときの読み込み", () => {
  const sample = createSampleTimeline(3);
  const expected = extract(sample).entries;

  test.each([1, 7, 64, 100_000])("%d 文字ずつ渡しても一括と同じ結果になる", (size) => {
    const withNoise = {
      rawSignals: [{ position: { LatLng: "35.1°, 139.1°", note: 'quote " and ] } [ {' } }],
      ...sample,
      userLocationProfile: { frequentPlaces: [{ label: "semanticSegments" }] },
    };
    const result = extract(withNoise, size);
    expect(result.format).toBe("ondevice-android");
    expect(result.entries).toEqual(expected);
  });

  test("iOS のセグメント配列と旧形式も分割して読める", () => {
    const ios = extract(sample.semanticSegments, 13);
    expect(ios.format).toBe("ondevice-ios");
    expect(ios.entries).toEqual(expected);
    expect(extract(legacy, 5).entries).toEqual(extract(legacy).entries);
  });
});

test("rawSignals の位置は誤差の大きい点を除き、時間の空いたところで区切る", () => {
  const signal = (time: string, accuracyMeters: number) => ({
    position: { LatLng: "35.0°, 139.0°", accuracyMeters, timestamp: time },
  });
  const { entries, records } = extract({
    rawSignals: [
      signal("2026-01-01T00:00:00Z", 10),
      signal("2026-01-01T00:01:00Z", 500),
      signal("2026-01-01T00:02:00Z", 10),
      signal("2026-01-01T01:00:00Z", 10),
      signal("2026-01-01T01:01:00Z", 10),
    ],
  });
  expect(records).toHaveLength(5);
  expect(entries.map((entry) => (entry.kind === "path" ? entry.points.length : 0))).toStrictEqual([
    2, 2,
  ]);
});

test("元データから滞在の場所と移動の出発地・到着地を取り出す", () => {
  expect(
    rawRecordPlaces({
      data: { visit: { topCandidate: { placeLocation: "geo:35.659500,139.700500" } } },
      end: 1,
      group: "root",
      start: 0,
    }),
  ).toEqual([{ lat: 35.6595, lng: 139.7005 }]);
  expect(
    rawRecordPlaces({
      data: { placeVisit: { location: { latitudeE7: 356_812_000, longitudeE7: 1_397_671_000 } } },
      end: 1,
      group: "timelineObjects",
      start: 0,
    }),
  ).toEqual([{ lat: 35.6812, lng: 139.7671 }]);
  expect(
    rawRecordPlaces({
      data: {
        activity: {
          end: { latLng: "35.6812°, 139.7671°" },
          start: { latLng: "35.6595°, 139.7005°" },
        },
      },
      end: 1,
      group: "semanticSegments",
      start: 0,
    }),
  ).toEqual([
    { lat: 35.6595, lng: 139.7005 },
    { lat: 35.6812, lng: 139.7671 },
  ]);
  expect(
    rawRecordPlaces({
      data: {
        timelinePath: [
          { point: "35.1°, 139.1°" },
          { point: "35.2°, 139.2°" },
          { point: "35.3°, 139.3°" },
        ],
      },
      end: 1,
      group: "semanticSegments",
      start: 0,
    }),
  ).toEqual([
    { lat: 35.1, lng: 139.1 },
    { lat: 35.3, lng: 139.3 },
  ]);
  expect(
    rawRecordPlaces({ data: { position: {} }, end: 1, group: "rawSignals", start: 0 }),
  ).toEqual([]);
});
