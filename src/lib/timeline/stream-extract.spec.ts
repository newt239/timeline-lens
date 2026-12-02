import { describe, expect, test } from "vite-plus/test";

import { parseTimeline } from "#/lib/timeline/parse";
import { createSampleTimeline } from "#/lib/timeline/sample";
import { createTimelineExtractor } from "#/lib/timeline/stream-extract";

const extractInChunks = (text: string, size: number) => {
  const extractor = createTimelineExtractor();
  for (let index = 0; index < text.length; index += size) {
    extractor.write(text.slice(index, index + size));
  }
  return extractor.end();
};

describe("createTimelineExtractor", () => {
  const sample = createSampleTimeline(3);
  const withNoise = {
    rawSignals: [{ position: { LatLng: "35.1°, 139.1°", note: 'quote " and ] } [ {' } }],
    ...sample,
    userLocationProfile: { frequentPlaces: [{ label: "semanticSegments" }] },
  };
  const expected = parseTimeline(sample).entries;

  test.each([1, 7, 64, 100_000])("%d 文字ずつ渡しても一括解析と同じ結果になる", (size) => {
    const result = extractInChunks(JSON.stringify(withNoise), size);
    expect(result.format).toBe("ondevice-android");
    expect(result.entries).toEqual(expected);
  });

  test("iOS のセグメント配列を読める", () => {
    const result = extractInChunks(JSON.stringify(sample.semanticSegments), 13);
    expect(result.format).toBe("ondevice-ios");
    expect(result.entries).toEqual(expected);
  });

  test("旧形式の timelineObjects を読める", () => {
    const legacy = {
      timelineObjects: [
        {
          placeVisit: {
            duration: {
              endTimestamp: "2026-11-02T00:00:00Z",
              startTimestamp: "2026-11-01T15:00:00Z",
            },
            location: { latitudeE7: 356_595_000, longitudeE7: 1_397_005_000, name: "家" },
          },
        },
      ],
    };
    const result = extractInChunks(JSON.stringify(legacy, null, 2), 5);
    expect(result.format).toBe("legacy");
    expect(result.entries).toEqual(parseTimeline(legacy).entries);
  });

  test("対応する配列がなければ形式は未確定のまま", () => {
    expect(extractInChunks(JSON.stringify({ locations: [{ a: 1 }] }), 4).format).toBeUndefined();
  });

  test("途中で切れた JSON はエラーにする", () => {
    expect(() => extractInChunks('{"semanticSegments": [{"a": 1}', 4)).toThrow(SyntaxError);
  });
});
