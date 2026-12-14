import { expect, test } from "vite-plus/test";

import { createSampleTimeline } from "#/features/loader/sample";
import { prepareDataset } from "#/lib/timeline/dataset";
import { createTimelineExtractor } from "#/lib/timeline/parse";
import {
  aggregateByPeriod,
  aggregateDays,
  rankDayPlaces,
  rankPlaces,
  summarize,
  summarizeDays,
} from "#/lib/timeline/stats";

const sample = () => {
  const extractor = createTimelineExtractor();
  extractor.write(JSON.stringify(createSampleTimeline(60)));
  return prepareDataset(extractor.end());
};

test("日ごとの集計から作った週・月の集計は記録から直接集計した結果と一致する", () => {
  const { entries, days } = sample();

  for (const granularity of ["day", "week", "month"] as const) {
    const fromDays = aggregateDays(days, granularity);
    const fromEntries = aggregateByPeriod(entries, granularity);
    expect(fromDays.map((period) => period.key)).toStrictEqual(
      fromEntries.map((period) => period.key),
    );
    for (const [index, period] of fromDays.entries()) {
      const expected = fromEntries[index]!;
      expect(period.visitCount).toBe(expected.visitCount);
      expect(period.stayMs).toBe(expected.stayMs);
      expect(period.moveMs).toBe(expected.moveMs);
      expect(period.distanceMeters).toBeCloseTo(expected.distanceMeters, 6);
    }
  }

  const total = summarizeDays(days);
  expect(total.visitCount).toBe(summarize(entries).visitCount);
  expect(total.distanceMeters).toBeCloseTo(summarize(entries).distanceMeters, 6);

  expect(
    rankDayPlaces(days).map((place) => [place.key, place.visitCount, place.stayMs]),
  ).toStrictEqual(rankPlaces(entries).map((place) => [place.key, place.visitCount, place.stayMs]));
});
