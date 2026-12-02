import { useDeferredValue, useMemo, useState } from "react";

import { Button, Card, Checkbox, Switch, TextArea } from "@heroui/react";
import { CheckIcon, CopyIcon, DownloadSimpleIcon } from "@phosphor-icons/react";

import { buildRawExport, collectKeyPaths } from "#/features/export/raw-export";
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
  const excluded = new Set(excludedKeys);
  const pretty = params.get("pretty") === "on";
  const [copied, setCopied] = useState(false);

  const keyPaths = useMemo(() => collectKeyPaths(records), [records]);
  const deferredExcluded = useDeferredValue(excludedKeys.join("\n"));
  const text = useMemo(
    () =>
      JSON.stringify(
        buildRawExport(records, new Set(deferredExcluded.split("\n"))),
        null,
        pretty ? 2 : undefined,
      ),
    [records, deferredExcluded, pretty],
  );

  const toggle = (path: string, isIncluded: boolean) => {
    setCopied(false);
    const next = isIncluded ? excludedKeys.filter((key) => key !== path) : [...excludedKeys, path];
    setSearchParams({ exclude: next.length > 0 ? next : [""] });
  };

  return (
    <Card>
      <Card.Header className="flex flex-row flex-wrap items-baseline justify-between gap-3">
        <Card.Title className="text-2xl font-bold">AI に渡す</Card.Title>
        <span className="font-bold">{formatRange(range)}</span>
      </Card.Header>
      <Card.Content className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-3 tabular-nums">
          <p>
            <span className="text-3xl font-bold">{records.length.toLocaleString("ja-JP")}</span>
            <span className="ml-1 text-sm font-bold">件</span>
          </p>
          <p>
            <span className="text-3xl font-bold">{text.length.toLocaleString("ja-JP")}</span>
            <span className="ml-1 text-sm font-bold">文字</span>
          </p>
        </div>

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
                  isSelected={!excluded.has(path)}
                  isDisabled={isParentExcluded}
                  onChange={(isSelected) => {
                    toggle(path, isSelected);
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
                  `timeline_${range.from}_${range.to}.json`,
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
