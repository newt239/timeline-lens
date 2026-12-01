import { useId, useMemo, useState } from "react";

import { ExportPanel } from "#/components/export-panel";
import { FileLoader } from "#/components/file-loader";
import { PeriodChart } from "#/components/period-chart";
import { PeriodTable } from "#/components/period-table";
import { TimelineMap } from "#/components/timeline-map";
import { formatDistance, formatDuration, periodRange, toDateKey } from "#/lib/date";
import { activityLabel } from "#/lib/timeline/labels";
import { aggregateByPeriod, filterByRange, rankPlaces, summarize } from "#/lib/timeline/stats";

import type { Granularity } from "#/lib/date";
import type { DateRange } from "#/lib/timeline/stats";
import type { TimelineEntry } from "#/lib/timeline/types";

type Dataset = { entries: TimelineEntry[]; source: string; fullRange: DateRange };

const GRANULARITY_LABELS: Record<Granularity, string> = { day: "日", month: "月", week: "週" };

export const App = () => {
  const id = useId();
  const [dataset, setDataset] = useState<Dataset>();
  const [range, setRange] = useState<DateRange>({ from: "", to: "" });
  const [granularity, setGranularity] = useState<Granularity>("day");
  const [metric, setMetric] = useState<"distance" | "stay">("distance");
  const [layers, setLayers] = useState({ activities: true, paths: true, visits: true });

  const filtered = useMemo(
    () => (dataset && range.from && range.to ? filterByRange(dataset.entries, range) : []),
    [dataset, range],
  );
  const periods = useMemo(() => aggregateByPeriod(filtered, granularity), [filtered, granularity]);
  const total = useMemo(() => summarize(periods), [periods]);
  const topPlaces = useMemo(() => rankPlaces(filtered).slice(0, 5), [filtered]);

  const handleLoad = (entries: TimelineEntry[], source: string) => {
    const fullRange = {
      from: toDateKey(entries[0]?.start ?? Date.now()),
      to: toDateKey(entries.at(-1)?.start ?? Date.now()),
    };
    setDataset({ entries, fullRange, source });
    setRange(fullRange);
  };

  const selectPeriod = (key: string) => {
    setRange(periodRange(key, granularity));
  };

  return (
    <>
      <header className="header">
        <h1>Timeline Lens</h1>
        <p>
          Google マップのタイムラインをブラウザ内で集計し、AI に渡す範囲を自分で決めるためのツール
        </p>
      </header>
      <main className="main">
        {!dataset && <FileLoader onLoad={handleLoad} />}
        {dataset && (
          <>
            <section className="card toolbar" aria-label="表示範囲">
              <span className="muted">
                {dataset.source} / {dataset.entries.length.toLocaleString("ja-JP")} 件 (
                {dataset.fullRange.from} 〜 {dataset.fullRange.to})
              </span>
              <label>
                開始
                <input
                  type="date"
                  value={range.from}
                  min={dataset.fullRange.from}
                  max={range.to}
                  onChange={(event) => {
                    setRange({ ...range, from: event.currentTarget.value });
                  }}
                />
              </label>
              <label>
                終了
                <input
                  type="date"
                  value={range.to}
                  min={range.from}
                  max={dataset.fullRange.to}
                  onChange={(event) => {
                    setRange({ ...range, to: event.currentTarget.value });
                  }}
                />
              </label>
              <label>
                集計単位
                <select
                  value={granularity}
                  onChange={(event) => {
                    setGranularity(event.currentTarget.value as Granularity);
                  }}
                >
                  {Object.entries(GRANULARITY_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setRange(dataset.fullRange);
                }}
              >
                全期間
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setDataset(undefined);
                }}
              >
                別のファイルを読み込む
              </button>
            </section>

            <section className="stats" aria-label="合計">
              <div className="stat">
                <span>訪問</span>
                <b>{total.visitCount.toLocaleString("ja-JP")} 件</b>
              </div>
              <div className="stat">
                <span>滞在</span>
                <b>{formatDuration(total.stayMs)}</b>
              </div>
              <div className="stat">
                <span>移動距離</span>
                <b>{formatDistance(total.distanceMeters)}</b>
              </div>
              <div className="stat">
                <span>移動時間</span>
                <b>{formatDuration(total.moveMs)}</b>
              </div>
            </section>

            <div className="two-columns">
              <section className="card" aria-labelledby={`${id}-map`}>
                <div className="section-header">
                  <h2 id={`${id}-map`}>地図</h2>
                  <div className="inline-options">
                    {(
                      [
                        ["visits", "滞在"],
                        ["activities", "移動"],
                        ["paths", "軌跡"],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="check">
                        <input
                          type="checkbox"
                          checked={layers[key]}
                          onChange={(event) => {
                            setLayers({ ...layers, [key]: event.currentTarget.checked });
                          }}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
                <TimelineMap entries={filtered} layers={layers} />
                <p className="muted small">
                  地図タイルは OpenStreetMap
                  から取得するため、表示している範囲のタイル画像のリクエストは OpenStreetMap
                  に届きます。タイムラインのデータそのものは送信されません。
                </p>
              </section>

              <section className="card" aria-labelledby={`${id}-places`}>
                <h2 id={`${id}-places`}>よく滞在した場所</h2>
                <ol className="places">
                  {topPlaces.map((place) => (
                    <li key={place.key}>
                      <b>
                        {place.name ??
                          (place.semanticType === "HOME"
                            ? "自宅"
                            : place.semanticType === "WORK"
                              ? "職場"
                              : `${place.location.lat.toFixed(4)}, ${place.location.lng.toFixed(4)}`)}
                      </b>
                      <span className="muted">
                        {place.visitCount} 回 / {formatDuration(place.stayMs)}
                      </span>
                    </li>
                  ))}
                </ol>
                <h2>移動手段</h2>
                <ul className="modes">
                  {Object.entries(total.byActivity)
                    .toSorted(([, a], [, b]) => b.distanceMeters - a.distanceMeters)
                    .map(([type, totals]) => (
                      <li key={type}>
                        <b>{activityLabel(type)}</b>
                        <span className="muted">
                          {formatDistance(totals.distanceMeters)} /{" "}
                          {formatDuration(totals.durationMs)}
                        </span>
                      </li>
                    ))}
                </ul>
              </section>
            </div>

            <section className="card" aria-labelledby={`${id}-periods`}>
              <div className="section-header">
                <h2 id={`${id}-periods`}>{GRANULARITY_LABELS[granularity]}ごとの統計</h2>
                <select
                  aria-label="グラフの指標"
                  value={metric}
                  onChange={(event) => {
                    setMetric(event.currentTarget.value === "stay" ? "stay" : "distance");
                  }}
                >
                  <option value="distance">移動距離</option>
                  <option value="stay">滞在時間</option>
                </select>
              </div>
              <p className="muted small">棒や期間名をクリックすると、その期間に絞り込みます。</p>
              <PeriodChart
                periods={periods}
                granularity={granularity}
                metric={metric}
                onSelect={selectPeriod}
              />
              <PeriodTable periods={periods} granularity={granularity} onSelect={selectPeriod} />
            </section>

            <ExportPanel entries={dataset.entries} range={range} granularity={granularity} />
          </>
        )}
      </main>
      <footer className="footer muted small">
        解析はすべてブラウザ内で行います。地図 © OpenStreetMap contributors
      </footer>
    </>
  );
};
