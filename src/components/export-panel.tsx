import { useId, useMemo, useState } from "react";

import { defaultExportOptions, renderExport } from "#/lib/timeline/export";

import type { Granularity } from "#/lib/date";
import type { ExportOptions } from "#/lib/timeline/export";
import type { DateRange } from "#/lib/timeline/stats";
import type { TimelineEntry } from "#/lib/timeline/types";

type Props = {
  entries: TimelineEntry[];
  range: DateRange;
  granularity: Granularity;
};

type BooleanKey = {
  [Key in keyof ExportOptions]: ExportOptions[Key] extends boolean ? Key : never;
}[keyof ExportOptions];

const CHECKBOXES: { key: BooleanKey; label: string; requires?: BooleanKey }[] = [
  { key: "includePeriodStats", label: "期間別の統計" },
  { key: "includeVisits", label: "滞在の一覧" },
  { key: "includeActivities", label: "移動の一覧" },
  { key: "includeCoordinates", label: "座標" },
  { key: "includePaths", label: "移動経路 (旧形式のみ)", requires: "includeCoordinates" },
  { key: "includePlaceNames", label: "場所の名前 (旧形式のみ)" },
  { key: "maskHomeWork", label: "自宅・職場の座標と名前を伏せる" },
];

const DIGIT_LABELS: Record<number, string> = {
  1: "1 桁 (約 10km)",
  2: "2 桁 (約 1km)",
  3: "3 桁 (約 100m)",
  4: "4 桁 (約 10m)",
  5: "5 桁 (約 1m)",
};

const download = (text: string, filename: string, type: string) => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
};

export const ExportPanel = ({ entries, range, granularity }: Props) => {
  const id = useId();
  const [options, setOptions] = useState<Omit<ExportOptions, "granularity" | "range">>(() =>
    defaultExportOptions(range),
  );
  const [copied, setCopied] = useState(false);

  const fullOptions = useMemo(
    () => ({ ...options, granularity, range }),
    [options, granularity, range],
  );
  const text = useMemo(() => renderExport(entries, fullOptions), [entries, fullOptions]);

  const update = (patch: Partial<ExportOptions>) => {
    setCopied(false);
    setOptions((current) => ({ ...current, ...patch }));
  };

  const extension = options.format === "json" ? "json" : "md";
  const filename = `timeline_${range.from}_${range.to}.${extension}`;

  return (
    <section className="card" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>AI に渡すデータを作る</h2>
      <p className="muted">
        上で選んだ期間 ({range.from} 〜 {range.to})
        と集計単位で出力します。必要な項目だけを選んでください。
      </p>
      <div className="export-grid">
        <fieldset>
          <legend>含める項目</legend>
          {CHECKBOXES.map(({ key, label, requires }) => (
            <label key={key} className="check">
              <input
                type="checkbox"
                checked={options[key]}
                disabled={requires ? !options[requires] : false}
                onChange={(event) => {
                  update({ [key]: event.currentTarget.checked });
                }}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>粒度</legend>
          <label>
            座標の精度
            <select
              value={options.coordinateDigits}
              disabled={!options.includeCoordinates}
              onChange={(event) => {
                update({ coordinateDigits: Number(event.currentTarget.value) });
              }}
            >
              {Object.entries(DIGIT_LABELS).map(([digits, label]) => (
                <option key={digits} value={digits}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            時刻
            <select
              value={options.timePrecision}
              onChange={(event) => {
                update({
                  timePrecision: event.currentTarget.value === "minute" ? "minute" : "hour",
                });
              }}
            >
              <option value="hour">時間単位</option>
              <option value="minute">分単位</option>
            </select>
          </label>
          <label>
            短い滞在を除く
            <select
              value={options.minStayMinutes}
              disabled={!options.includeVisits}
              onChange={(event) => {
                update({ minStayMinutes: Number(event.currentTarget.value) });
              }}
            >
              {[0, 10, 30, 60].map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes === 0 ? "除かない" : `${minutes} 分未満`}
                </option>
              ))}
            </select>
          </label>
          <label>
            よく滞在した場所
            <select
              value={options.topPlaceCount}
              onChange={(event) => {
                update({ topPlaceCount: Number(event.currentTarget.value) });
              }}
            >
              {[0, 5, 10, 20].map((count) => (
                <option key={count} value={count}>
                  {count === 0 ? "出さない" : `上位 ${count} 件`}
                </option>
              ))}
            </select>
          </label>
          <label>
            形式
            <select
              value={options.format}
              onChange={(event) => {
                update({ format: event.currentTarget.value === "json" ? "json" : "markdown" });
              }}
            >
              <option value="markdown">Markdown</option>
              <option value="json">JSON</option>
            </select>
          </label>
        </fieldset>
      </div>
      <div className="export-actions">
        <span className="muted">{text.length.toLocaleString("ja-JP")} 文字</span>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(text).then(() => {
              setCopied(true);
            });
          }}
        >
          {copied ? "コピーしました" : "クリップボードにコピー"}
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            download(
              text,
              filename,
              options.format === "json" ? "application/json" : "text/markdown",
            );
          }}
        >
          ダウンロード
        </button>
      </div>
      <label htmlFor={`${id}-preview`} className="muted">
        プレビュー
      </label>
      <textarea id={`${id}-preview`} className="preview" value={text} readOnly rows={16} />
    </section>
  );
};
