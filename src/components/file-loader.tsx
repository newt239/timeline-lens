import { useId, useState } from "react";

import { mergeEntries, parseTimeline } from "#/lib/timeline/parse";
import { createSampleTimeline } from "#/lib/timeline/sample";

import type { TimelineEntry } from "#/lib/timeline/types";

type Props = {
  onLoad: (entries: TimelineEntry[], sourceLabel: string) => void;
};

const FORMAT_LABELS = {
  legacy: "Takeout (旧形式)",
  "ondevice-android": "端末のタイムライン (Android)",
  "ondevice-ios": "端末のタイムライン (iOS)",
} as const;

export const FileLoader = ({ onLoad }: Props) => {
  const id = useId();
  const [error, setError] = useState<string>();
  const [isLoading, setIsLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const loadFiles = async (files: File[]) => {
    if (files.length === 0) {
      return;
    }
    setError(undefined);
    setIsLoading(true);
    try {
      const results = await Promise.all(
        files.map(async (file) => {
          const json: unknown = JSON.parse(await file.text());
          return parseTimeline(json);
        }),
      );
      const formats = [...new Set(results.map((result) => FORMAT_LABELS[result.format]))];
      const entries = mergeEntries(...results.map((result) => result.entries));
      if (entries.length === 0) {
        setError("ファイルから滞在・移動の記録を読み取れませんでした。");
        return;
      }
      onLoad(entries, `${files.length} ファイル / ${formats.join("・")}`);
    } catch (error_) {
      setError(
        error_ instanceof SyntaxError
          ? "JSON として読み込めませんでした。"
          : error_ instanceof Error
            ? error_.message
            : String(error_),
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section className="card loader" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>タイムラインを読み込む</h2>
      <p>
        ファイルはこのブラウザの中だけで解析し、どこにも送信しません。読み込んだデータはページを閉じると消えます。
      </p>
      <label
        htmlFor={`${id}-file`}
        className={isDragging ? "dropzone is-dragging" : "dropzone"}
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => {
          setIsDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          void loadFiles([...event.dataTransfer.files]);
        }}
      >
        <span>
          {isLoading ? "解析しています…" : "JSON ファイルをドロップ、またはクリックして選択"}
        </span>
        <input
          id={`${id}-file`}
          type="file"
          accept=".json,application/json"
          multiple
          onChange={(event) => {
            void loadFiles([...(event.currentTarget.files ?? [])]);
          }}
        />
      </label>
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role */}
      <p role="alert" className="error">
        {error}
      </p>
      <details>
        <summary>対応しているファイル</summary>
        <ul>
          <li>
            Android: 設定 → 位置情報 → 位置情報サービス → タイムライン →「タイムライン
            データをエクスポート」で保存した <code>Timeline.json</code>
          </li>
          <li>iOS: Google マップのタイムライン設定からエクスポートした JSON</li>
          <li>
            旧 Google Takeout の <code>Semantic Location History/年/年_月.json</code>
            (複数選択でまとめて読み込めます)
          </li>
        </ul>
      </details>
      <button
        type="button"
        className="secondary"
        onClick={() => {
          onLoad(parseTimeline(createSampleTimeline()).entries, "サンプルデータ");
        }}
      >
        サンプルデータで試す
      </button>
    </section>
  );
};
