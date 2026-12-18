import { Suspense, use, useDeferredValue, useMemo, useState } from "react";

import { Button, Card, Checkbox, Disclosure, Spinner, Switch, TextArea } from "@heroui/react";
import { CheckIcon, CopyIcon, DownloadSimpleIcon, MapPinAreaIcon } from "@phosphor-icons/react";

import { isAreaSelected, locateVisits } from "#/features/export/area-filter";
import { AreaSection } from "#/features/export/area-section";
import { buildRawExport, buildRecordArray, collectKeyPaths } from "#/features/export/raw-export";
import { loadAreaLocator } from "#/lib/area/load";
import { formatRange } from "#/lib/date";
import { downloadBlob } from "#/lib/download";
import { setSearchParams, useSearchParams } from "#/lib/router";

import type { DateRange } from "#/lib/date";
import type { RawRecord } from "#/lib/timeline/types";

type Props = {
  records: RawRecord[];
  range: DateRange;
};

const PREVIEW_LIMIT = 20_000;

export const ExportPage = ({ records, range }: Props) => {
  const params = useSearchParams();
  const excludedKeys = params.has("exclude")
    ? params.getAll("exclude").filter(Boolean)
    : ["rawSignals.wifiScan"];
  const pretty = params.get("pretty") === "on";
  const areaCodes = params.getAll("area").filter(Boolean);
  const [copied, setCopied] = useState(false);
  const [isAreaOpen, setAreaOpen] = useState(areaCodes.length > 0);

  const locate = areaCodes.length > 0 ? use(loadAreaLocator()) : undefined;
  const isAreaMode = locate !== undefined;
  const areaKey = areaCodes.join(",");
  const outputRecords = useMemo(() => {
    if (locate === undefined) {
      return records;
    }
    if (locate === null) {
      return [];
    }
    const selected = new Set(areaKey.split(","));
    return locateVisits(records, locate)
      .filter(({ area }) => isAreaSelected(area, selected))
      .map(({ record }) => record);
  }, [records, locate, areaKey]);

  const keyPaths = useMemo(() => collectKeyPaths(outputRecords), [outputRecords]);
  const deferredExcluded = useDeferredValue(excludedKeys.join("\n"));
  const text = useMemo(() => {
    const excluded = new Set(deferredExcluded.split("\n"));
    return JSON.stringify(
      isAreaMode
        ? buildRecordArray(outputRecords, excluded)
        : buildRawExport(outputRecords, excluded),
      null,
      pretty ? 2 : undefined,
    );
  }, [outputRecords, isAreaMode, deferredExcluded, pretty]);

  return (
    <Card>
      <Card.Header className="flex flex-row flex-wrap items-baseline justify-between gap-3">
        <Card.Title className="text-2xl font-bold">AI に渡す</Card.Title>
        <span className="font-bold">{formatRange(range)}</span>
      </Card.Header>
      <Card.Content className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-3 tabular-nums">
          <p>
            <span className="text-3xl font-bold">
              {outputRecords.length.toLocaleString("ja-JP")}
            </span>
            <span className="ml-1 text-sm font-bold">件</span>
          </p>
          <p>
            <span className="text-3xl font-bold">{text.length.toLocaleString("ja-JP")}</span>
            <span className="ml-1 text-sm font-bold">文字</span>
          </p>
        </div>

        <Disclosure isExpanded={isAreaOpen} onExpandedChange={setAreaOpen}>
          <Disclosure.Heading>
            <Button slot="trigger" variant="secondary">
              <MapPinAreaIcon aria-hidden weight="bold" />
              エリアで絞り込む
              <Disclosure.Indicator />
            </Button>
          </Disclosure.Heading>
          <Disclosure.Content>
            <Disclosure.Body className="pt-4">
              {isAreaOpen && (
                <Suspense fallback={<Spinner aria-label="エリアを判定中" />}>
                  <AreaSection
                    records={records}
                    selected={areaCodes}
                    onChange={(next) => {
                      setCopied(false);
                      setSearchParams({ area: next.length > 0 ? next : undefined });
                    }}
                  />
                </Suspense>
              )}
            </Disclosure.Body>
          </Disclosure.Content>
        </Disclosure>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 flex w-full items-center justify-between gap-3 text-sm font-bold">
            含めるキー
            <a href="/keys" className="text-accent underline underline-offset-4">
              キーの解説
            </a>
          </legend>
          <div className="max-h-80 overflow-y-auto rounded-2xl border border-default p-3">
            {keyPaths.map((path) => {
              const depth = path.split(".").length - 1;
              const isParentExcluded = excludedKeys.some((key) => path.startsWith(`${key}.`));
              return (
                <Checkbox
                  key={path}
                  className="py-1"
                  style={{ paddingLeft: `${depth * 1.25}rem` }}
                  isSelected={!excludedKeys.includes(path)}
                  isDisabled={isParentExcluded}
                  onChange={(isSelected) => {
                    setCopied(false);
                    const next = isSelected
                      ? excludedKeys.filter((key) => key !== path)
                      : [...excludedKeys, path];
                    setSearchParams({ exclude: next.length > 0 ? next : [""] });
                  }}
                >
                  <Checkbox.Content>
                    <Checkbox.Control>
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    <span className={`font-mono text-sm ${depth === 0 ? "font-bold" : ""}`}>
                      {path === "root" ? "(配列)" : path.split(".").at(-1)}
                    </span>
                  </Checkbox.Content>
                </Checkbox>
              );
            })}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Switch
            isSelected={pretty}
            onChange={(isSelected) => {
              setCopied(false);
              setSearchParams({ pretty: isSelected ? "on" : undefined });
            }}
          >
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              <span className="font-medium">改行して整形</span>
            </Switch.Content>
          </Switch>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              onPress={() => {
                downloadBlob(
                  new Blob([text], { type: "application/json" }),
                  `timeline${isAreaMode ? "_area" : ""}_${range.from}_${range.to}.json`,
                );
              }}
            >
              <DownloadSimpleIcon aria-hidden weight="bold" />
              保存
            </Button>
            <Button
              onPress={() => {
                navigator.clipboard
                  .writeText(text)
                  .then(() => {
                    setCopied(true);
                  })
                  .catch(() => {
                    setCopied(false);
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
          value={text.length > PREVIEW_LIMIT ? `${text.slice(0, PREVIEW_LIMIT)}…` : text}
          readOnly
        />
      </Card.Content>
    </Card>
  );
};
