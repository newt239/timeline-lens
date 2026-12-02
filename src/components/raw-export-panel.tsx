import { useDeferredValue, useMemo, useState } from "react";

import { Button, Card, Checkbox, Switch, TextArea } from "@heroui/react";
import { CheckIcon, CopyIcon, DownloadSimpleIcon } from "@phosphor-icons/react";

import { formatRange } from "#/lib/date";
import {
  buildRawExport,
  collectKeyPaths,
  DEFAULT_EXCLUDED_KEYS,
  filterRecords,
  renderRawExport,
} from "#/lib/timeline/raw-export";

import type { DateRange } from "#/lib/timeline/stats";
import type { RawRecord } from "#/lib/timeline/types";

type Props = {
  records: RawRecord[];
  range: DateRange;
};

const PREVIEW_LIMIT = 20_000;

const download = (text: string, filename: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
};

const ancestors = (path: string) => {
  const parts = path.split(".");
  return parts.slice(1).map((_, index) => parts.slice(0, index + 1).join("."));
};

const keyLabel = (path: string) => {
  const name = path.split(".").at(-1) ?? path;
  return name === "root" ? "(配列)" : name;
};

export const RawExportPanel = ({ records, range }: Props) => {
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(
    () => new Set(DEFAULT_EXCLUDED_KEYS),
  );
  const [pretty, setPretty] = useState(false);
  const [copied, setCopied] = useState(false);

  const inRange = useMemo(() => filterRecords(records, range), [records, range]);
  const keyPaths = useMemo(() => collectKeyPaths(inRange), [inRange]);
  const deferredExcluded = useDeferredValue(excluded);
  const text = useMemo(
    () => renderRawExport(buildRawExport(inRange, deferredExcluded), pretty),
    [inRange, deferredExcluded, pretty],
  );

  const toggle = (path: string, isIncluded: boolean) => {
    setCopied(false);
    setExcluded((current) => {
      const next = new Set(current);
      if (isIncluded) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  return (
    <Card>
      <Card.Header className="flex flex-row flex-wrap items-baseline justify-between gap-3">
        <Card.Title className="text-2xl font-bold">AI に渡す</Card.Title>
        <span className="font-bold">{formatRange(range.from, range.to)}</span>
      </Card.Header>
      <Card.Content className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-3 tabular-nums">
          <p>
            <span className="text-3xl font-bold">{inRange.length.toLocaleString("ja-JP")}</span>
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
              const isParentExcluded = ancestors(path).some((parent) => excluded.has(parent));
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
                      {keyLabel(path)}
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
              setPretty(isSelected);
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
                download(text, `timeline_${range.from}_${range.to}.json`);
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
