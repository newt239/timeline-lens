import { use, useDeferredValue } from "react";
import type { ComponentProps } from "react";

import { Alert, Spinner, Switch } from "@heroui/react";
import { MapPinIcon, PlayCircleIcon, RobotIcon, SquaresFourIcon } from "@phosphor-icons/react";

import { ClearDataButton } from "#/components/clear-data-button";
import { PageNav } from "#/components/page-nav";
import { PageScrollButton } from "#/components/page-scroll-button";
import { RangeControls } from "#/components/range-controls";
import { SiteFooter } from "#/components/site-footer";
import { SiteHeader } from "#/components/site-header";
import { ExportPage } from "#/features/export/export-page";
import { FileLoader } from "#/features/loader/file-loader";
import { OverviewPage } from "#/features/overview/overview-page";
import { PlacesPage } from "#/features/places/places-page";
import { ReplayPage } from "#/features/replay/replay-page";
import { isWithinMonth, parseRange } from "#/lib/date";
import { setSearchParams, usePathname, useSearchParams } from "#/lib/router";

import type { RestoredDataset } from "#/app";
import type { HomeZone } from "#/lib/timeline/home-zone";
import type { RawRecord, TimelineEntry } from "#/lib/timeline/types";

type Props = {
  dataset: Promise<RestoredDataset>;
  storageError: string | undefined;
  onLoad: ComponentProps<typeof FileLoader>["onLoad"];
  onCloseSample: () => void;
  onClear: () => void;
};

const PAGES = [
  { icon: SquaresFourIcon, label: "概要", path: "/" },
  { icon: MapPinIcon, label: "場所", path: "/places" },
  { icon: PlayCircleIcon, label: "再生", path: "/replay" },
  { icon: RobotIcon, label: "出力", path: "/export" },
];

const NO_ENTRIES: TimelineEntry[] = [];

const NO_RECORDS: RawRecord[] = [];

const NO_ZONES: HomeZone[] = [];

export const Workspace = ({ dataset, storageError, onLoad, onCloseSample, onClear }: Props) => {
  const { source, isSample = false, error } = use(dataset);
  const pathname = usePathname();
  const params = useSearchParams();
  const requested = source && parseRange(params.get("from"), params.get("to"), source.fullRange);
  const requestedKey = requested ? `${requested.from}/${requested.to}` : "";
  const rangeKey = useDeferredValue(requestedKey);
  const [from = "", to = ""] = rangeKey.split("/");
  const range = { from, to };
  const page = PAGES.find((item) => item.path === pathname) ?? PAGES[0]!;
  const shownPath = useDeferredValue(page.path);
  const isRangePending = requestedKey !== rangeKey;
  const isDetailed = !from || isWithinMonth(range);
  const needs =
    shownPath === "/export"
      ? "records"
      : shownPath === "/places" && !isDetailed
        ? "days"
        : "entries";
  const isQueried = source !== undefined && from !== "";
  const records = isQueried && needs === "records" ? use(source.records(range)) : undefined;
  const days = isQueried && needs === "days" ? use(source.days(range)) : undefined;
  const entries = isQueried && needs === "entries" ? use(source.entries(range)) : undefined;
  const homeZones = source?.homeZones ?? NO_ZONES;
  const hiddenZones = params.get("blur") === "on" ? homeZones : NO_ZONES;
  const isFailed = isQueried && (records ?? days ?? entries) === null;
  const message = error ?? (isFailed ? "保存したデータを読み出せませんでした。" : storageError);

  return (
    <div className={`flex min-h-dvh flex-col ${source ? "pb-28 lg:pb-8 lg:pl-28" : ""}`}>
      <SiteHeader>
        {source && (
          <ClearDataButton
            needsConfirmation={!isSample}
            onClear={isSample ? onCloseSample : onClear}
          />
        )}
      </SiteHeader>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 pb-16">
        {message && (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{message}</Alert.Title>
            </Alert.Content>
          </Alert>
        )}
        {source && requested ? (
          <>
            <h1 className="sr-only">{page.label}</h1>
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
              <RangeControls
                range={requested}
                fullRange={source.fullRange}
                isPending={isRangePending}
                onRangeChange={(next) => {
                  setSearchParams({ from: next.from, to: next.to });
                }}
              />
              {shownPath !== "/export" && (
                <Switch
                  className="min-h-10"
                  isDisabled={homeZones.length === 0}
                  isSelected={hiddenZones.length > 0}
                  onChange={(next) => {
                    setSearchParams({ blur: next ? "on" : undefined });
                  }}
                >
                  <Switch.Content>
                    <Switch.Control>
                      <Switch.Thumb />
                    </Switch.Control>
                    <span className="font-medium">自宅付近をぼかす</span>
                  </Switch.Content>
                </Switch>
              )}
            </div>
            <div className="relative">
              <div
                aria-busy={isRangePending}
                className="flex flex-col gap-4 transition-opacity aria-busy:opacity-50 aria-busy:delay-150"
              >
                {shownPath === "/" && (
                  <OverviewPage
                    entries={entries ?? NO_ENTRIES}
                    hiddenZones={hiddenZones}
                    isDetailed={isDetailed}
                  />
                )}
                {shownPath === "/places" && (
                  <PlacesPage
                    key={rangeKey}
                    entries={entries ?? undefined}
                    days={days ?? undefined}
                    hiddenZones={hiddenZones}
                    range={range}
                  />
                )}
                {shownPath === "/replay" && (
                  <ReplayPage
                    key={rangeKey}
                    entries={entries ?? NO_ENTRIES}
                    hiddenZones={hiddenZones}
                    isDetailed={isDetailed}
                  />
                )}
                {shownPath === "/export" && (
                  <ExportPage records={records ?? NO_RECORDS} range={range} />
                )}
              </div>
              {isRangePending && (
                <div
                  role="status"
                  className="pointer-events-none absolute inset-x-0 top-40 z-[1050] flex justify-center transition-opacity delay-150 starting:opacity-0"
                >
                  <div className="flex rounded-full border border-default bg-overlay/90 p-3 shadow-overlay">
                    <Spinner aria-label="読み込み中" />
                  </div>
                </div>
              )}
            </div>
            {(shownPath === "/" || shownPath === "/replay") && <PageScrollButton />}
            <PageNav items={PAGES} activePath={page.path} />
          </>
        ) : (
          <FileLoader onLoad={onLoad} />
        )}
      </main>
      <SiteFooter />
    </div>
  );
};
