import { useMemo, useState } from "react";

import { Button, Card, Chip, Switch, TextArea } from "@heroui/react";
import { CheckIcon, CopyIcon, DownloadSimpleIcon, SparkleIcon } from "@phosphor-icons/react";

import { OptionSelect } from "#/components/option-select";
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

type PanelOptions = Omit<ExportOptions, "granularity" | "range">;

type BooleanKey = {
  [Key in keyof PanelOptions]: PanelOptions[Key] extends boolean ? Key : never;
}[keyof PanelOptions];

const SWITCHES: { key: BooleanKey; label: string; requires?: BooleanKey }[] = [
  { key: "includePeriodStats", label: "期間別の統計" },
  { key: "includeVisits", label: "滞在の一覧" },
  { key: "includeActivities", label: "移動の一覧" },
  { key: "includeCoordinates", label: "座標" },
  { key: "includePaths", label: "移動経路", requires: "includeCoordinates" },
  { key: "includePlaceNames", label: "場所の名前" },
  { key: "maskHomeWork", label: "自宅・職場を伏せる" },
];

const DIGIT_OPTIONS = [
  { id: "1", label: "約 10km" },
  { id: "2", label: "約 1km" },
  { id: "3", label: "約 100m" },
  { id: "4", label: "約 10m" },
  { id: "5", label: "約 1m" },
] as const;

const TIME_OPTIONS = [
  { id: "hour", label: "時間単位" },
  { id: "minute", label: "分単位" },
] as const;

const MIN_STAY_OPTIONS = [
  { id: "0", label: "すべて" },
  { id: "10", label: "10 分以上" },
  { id: "30", label: "30 分以上" },
  { id: "60", label: "1 時間以上" },
] as const;

const TOP_PLACE_OPTIONS = [
  { id: "0", label: "出さない" },
  { id: "5", label: "上位 5 件" },
  { id: "10", label: "上位 10 件" },
  { id: "20", label: "上位 20 件" },
] as const;

const FORMAT_OPTIONS = [
  { id: "markdown", label: "Markdown" },
  { id: "json", label: "JSON" },
] as const;

const download = (text: string, filename: string, type: string) => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
};

export const ExportPanel = ({ entries, range, granularity }: Props) => {
  const [options, setOptions] = useState<PanelOptions>(() => defaultExportOptions(range));
  const [copied, setCopied] = useState(false);

  const text = useMemo(
    () => renderExport(entries, { ...options, granularity, range }),
    [entries, options, granularity, range],
  );

  const update = (patch: Partial<PanelOptions>) => {
    setCopied(false);
    setOptions((current) => ({ ...current, ...patch }));
  };

  const isJson = options.format === "json";

  return (
    <Card>
      <Card.Header className="flex flex-row flex-wrap items-center justify-between gap-3">
        <Card.Title className="flex items-center gap-2 text-2xl font-bold">
          <SparkleIcon aria-hidden className="text-accent" weight="fill" />
          AI に渡す
        </Card.Title>
        <Chip color="accent" variant="soft">
          {range.from} 〜 {range.to}
        </Chip>
      </Card.Header>
      <Card.Content className="flex flex-col gap-6">
        <div className="grid gap-6 md:grid-cols-[1fr_1fr]">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-1">
            {SWITCHES.map(({ key, label, requires }) => (
              <Switch
                key={key}
                isSelected={options[key]}
                isDisabled={requires ? !options[requires] : false}
                onChange={(isSelected) => {
                  update({ [key]: isSelected });
                }}
              >
                <Switch.Content>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                  <span className="font-medium">{label}</span>
                </Switch.Content>
              </Switch>
            ))}
          </div>
          <div className="grid grid-cols-2 content-start gap-4">
            <OptionSelect
              label="座標の精度"
              value={String(options.coordinateDigits) as (typeof DIGIT_OPTIONS)[number]["id"]}
              options={[...DIGIT_OPTIONS]}
              isDisabled={!options.includeCoordinates}
              onChange={(value) => {
                update({ coordinateDigits: Number(value) });
              }}
            />
            <OptionSelect
              label="時刻"
              value={options.timePrecision}
              options={[...TIME_OPTIONS]}
              onChange={(value) => {
                update({ timePrecision: value });
              }}
            />
            <OptionSelect
              label="滞在の一覧"
              value={String(options.minStayMinutes) as (typeof MIN_STAY_OPTIONS)[number]["id"]}
              options={[...MIN_STAY_OPTIONS]}
              isDisabled={!options.includeVisits}
              onChange={(value) => {
                update({ minStayMinutes: Number(value) });
              }}
            />
            <OptionSelect
              label="よく滞在した場所"
              value={String(options.topPlaceCount) as (typeof TOP_PLACE_OPTIONS)[number]["id"]}
              options={[...TOP_PLACE_OPTIONS]}
              onChange={(value) => {
                update({ topPlaceCount: Number(value) });
              }}
            />
            <OptionSelect
              label="形式"
              value={options.format}
              options={[...FORMAT_OPTIONS]}
              onChange={(value) => {
                update({ format: value });
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="tabular-nums">
            <span className="text-3xl font-bold">{text.length.toLocaleString("ja-JP")}</span>
            <span className="ml-1 text-sm font-bold">文字</span>
          </p>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              onPress={() => {
                download(
                  text,
                  `timeline_${range.from}_${range.to}.${isJson ? "json" : "md"}`,
                  isJson ? "application/json" : "text/markdown",
                );
              }}
            >
              <DownloadSimpleIcon aria-hidden weight="bold" />
              保存
            </Button>
            <Button
              onPress={() => {
                void navigator.clipboard.writeText(text).then(() => {
                  setCopied(true);
                });
              }}
            >
              {copied ? (
                <CheckIcon aria-hidden weight="bold" />
              ) : (
                <CopyIcon aria-hidden weight="bold" />
              )}
              {copied ? "コピーしました" : "コピー"}
            </Button>
          </div>
        </div>

        <TextArea
          aria-label="出力のプレビュー"
          className="h-72 w-full font-mono text-xs"
          value={text}
          readOnly
        />
      </Card.Content>
    </Card>
  );
};
