import { describe, expect, test } from "vite-plus/test";

import { buildExportDocument, defaultExportOptions, renderExport } from "#/lib/timeline/export";
import { parseTimeline } from "#/lib/timeline/parse";
import { createSampleTimeline } from "#/lib/timeline/sample";
import { aggregateByPeriod, filterByRange } from "#/lib/timeline/stats";

const { entries } = parseTimeline(createSampleTimeline(14, new Date(2026, 10, 2)));
const range = { from: "2026-11-02", to: "2026-11-08" };

describe("集計", () => {
  test("日・週・月単位で集計できる", () => {
    const filtered = filterByRange(entries, range);
    expect(aggregateByPeriod(filtered, "day")).toHaveLength(7);
    // 2026-11-02 は月曜日なので 1 週にまとまる
    expect(aggregateByPeriod(filtered, "week").map((period) => period.key)).toEqual(["2026-11-02"]);
    expect(aggregateByPeriod(filtered, "month")).toHaveLength(1);
  });
});

describe("エクスポート", () => {
  test("既定では座標を含めず、統計だけを出す", () => {
    const text = renderExport(entries, defaultExportOptions(range));
    expect(text).toContain("## 期間別");
    expect(text).not.toContain("## 滞在");
    expect(text).not.toMatch(/35\.\d+/u);
  });

  test("座標を含めても自宅・職場は伏せる", () => {
    const document = buildExportDocument(entries, {
      ...defaultExportOptions(range),
      includeActivities: true,
      includeCoordinates: true,
      includeVisits: true,
    });
    const home = document.topPlaces?.find((place) => place.type === "自宅");
    expect(home).toBeDefined();
    expect(home?.coordinates).toBeUndefined();
    expect(document.visits?.some((visit) => visit.place === "自宅")).toBe(true);
    // 自宅 (35.6595, 139.7005) を起点とする移動の座標は出さない
    expect(JSON.stringify(document.moves)).not.toContain("35.66,139.7");
  });

  test("指定した桁数で座標を丸める", () => {
    const document = buildExportDocument(entries, {
      ...defaultExportOptions(range),
      coordinateDigits: 1,
      includeCoordinates: true,
      maskHomeWork: false,
    });
    for (const place of document.topPlaces ?? []) {
      for (const value of place.coordinates ?? []) {
        expect(value.toString()).toMatch(/^\d+(\.\d)?$/u);
      }
    }
  });

  test("JSON 形式で出力できる", () => {
    const text = renderExport(entries, { ...defaultExportOptions(range), format: "json" });
    expect(JSON.parse(text)).toMatchObject({ period: range });
  });
});
