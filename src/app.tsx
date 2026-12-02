import { useEffect, useMemo, useState } from "react";

import { Alert, Button, Card, Spinner, Tabs, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import {
  ChartBarIcon,
  FootprintsIcon,
  MapPinIcon,
  MapTrifoldIcon,
  PathIcon,
  RobotIcon,
  SquaresFourIcon,
  TrashIcon,
} from "@phosphor-icons/react";

import { ExportPanel } from "#/components/export-panel";
import { FileLoader } from "#/components/file-loader";
import { PeriodChart } from "#/components/period-chart";
import { PeriodTable } from "#/components/period-table";
import { RangeControls } from "#/components/range-controls";
import { SectionNav } from "#/components/section-nav";
import { StatTiles } from "#/components/stat-tiles";
import { TimelineMap } from "#/components/timeline-map";
import { ActivityBreakdown, TopPlaces } from "#/components/top-places";
import { periodRange, recentRange, toDateKey } from "#/lib/date";
import { aggregateByPeriod, filterByRange, rankPlaces, summarize } from "#/lib/timeline/stats";
import { clearStoredEntries, loadStoredEntries, saveEntries } from "#/lib/timeline/storage";
import { useHashView } from "#/lib/use-hash-view";

import type { LoadSource } from "#/components/file-loader";
import type { ChartMetric } from "#/components/period-chart";
import type { NavItem } from "#/components/section-nav";
import type { Granularity } from "#/lib/date";
import type { DateRange } from "#/lib/timeline/stats";
import type { TimelineEntry } from "#/lib/timeline/types";

type Dataset = { entries: TimelineEntry[]; fullRange: DateRange };

type LayerKey = "activities" | "paths" | "visits";

const GRANULARITY_LABELS: Record<Granularity, string> = { day: "日", month: "月", week: "週" };

const INITIAL_DAYS = 30;

const VIEWS = ["summary", "map", "places", "trend", "export"] as const;

type View = (typeof VIEWS)[number];

const NAV_ITEMS: NavItem<View>[] = [
  { icon: SquaresFourIcon, id: "summary", label: "概要" },
  { icon: MapTrifoldIcon, id: "map", label: "地図" },
  { icon: MapPinIcon, id: "places", label: "場所" },
  { icon: ChartBarIcon, id: "trend", label: "推移" },
  { icon: RobotIcon, id: "export", label: "出力" },
];

export const App = () => {
  const [dataset, setDataset] = useState<Dataset>();
  const [isRestoring, setIsRestoring] = useState(true);
  const view = useHashView(VIEWS, "summary");
  const [storageError, setStorageError] = useState<string>();
  const [range, setRange] = useState<DateRange>({ from: "", to: "" });
  const [granularity, setGranularity] = useState<Granularity>("day");
  const [metric, setMetric] = useState<ChartMetric>("distance");
  const [layers, setLayers] = useState<Set<LayerKey>>(
    () => new Set(["visits", "activities", "paths"]),
  );

  const filtered = useMemo(
    () => (dataset && range.from && range.to ? filterByRange(dataset.entries, range) : []),
    [dataset, range],
  );
  const periods = useMemo(() => aggregateByPeriod(filtered, granularity), [filtered, granularity]);
  const total = useMemo(() => summarize(periods), [periods]);
  const topPlaces = useMemo(() => rankPlaces(filtered).slice(0, 5), [filtered]);

  const showEntries = (entries: TimelineEntry[]) => {
    const fullRange = {
      from: toDateKey(entries[0]?.start ?? Date.now()),
      to: toDateKey(entries.at(-1)?.start ?? Date.now()),
    };
    setDataset({ entries, fullRange });
    setRange(recentRange(fullRange.from, fullRange.to, INITIAL_DAYS));
  };

  useEffect(() => {
    let isActive = true;
    loadStoredEntries()
      .then((entries) => {
        if (isActive && entries && entries.length > 0) {
          showEntries(entries);
        }
      })
      .catch(() => {
        if (isActive) {
          setStorageError("保存したデータを読み出せませんでした。");
        }
      })
      .finally(() => {
        if (isActive) {
          setIsRestoring(false);
        }
      });
    return () => {
      isActive = false;
    };
  }, []);

  const handleLoad = (entries: TimelineEntry[], source: LoadSource) => {
    setStorageError(undefined);
    showEntries(entries);
    if (source === "file") {
      saveEntries(entries).catch(() => {
        setStorageError("端末に保存できませんでした。リロードすると読み込み直しが必要です。");
      });
    }
  };

  const handleClear = () => {
    setDataset(undefined);
    setStorageError(undefined);
    window.history.replaceState(null, "", window.location.pathname);
    window.scrollTo({ top: 0 });
    clearStoredEntries().catch(() => {
      setStorageError("保存したデータを消去できませんでした。");
    });
  };

  return (
    <div className={`min-h-dvh ${dataset ? "pb-28 lg:pb-8 lg:pl-28" : ""}`}>
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4">
        <span className="flex items-center gap-2 text-lg font-bold">
          <MapTrifoldIcon aria-hidden className="size-6 text-accent" weight="fill" />
          Timeline Lens
        </span>
        {dataset && (
          <Button size="sm" variant="danger-soft" onPress={handleClear}>
            <TrashIcon aria-hidden weight="bold" />
            データを消去
          </Button>
        )}
      </header>
      <main className="mx-auto flex max-w-6xl flex-col gap-4 px-4 pb-16">
        {storageError && (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{storageError}</Alert.Title>
            </Alert.Content>
          </Alert>
        )}
        {isRestoring ? (
          <div className="flex justify-center py-24">
            <Spinner aria-label="保存したデータを読み出し中" />
          </div>
        ) : dataset ? (
          <>
            <RangeControls
              range={range}
              fullRange={dataset.fullRange}
              granularity={granularity}
              onRangeChange={setRange}
              onGranularityChange={setGranularity}
            />
            {view === "summary" && <StatTiles total={total} />}

            {view === "map" && (
              <Card className="overflow-hidden p-0">
                <Card.Header className="flex flex-row flex-wrap items-center justify-between gap-3 px-4 pt-4">
                  <Card.Title className="text-lg font-bold">地図</Card.Title>
                  <ToggleButtonGroup
                    size="sm"
                    selectionMode="multiple"
                    selectedKeys={layers}
                    onSelectionChange={(keys) => {
                      setLayers(new Set([...keys].map(String) as LayerKey[]));
                    }}
                  >
                    <ToggleButton id="visits">
                      <MapPinIcon aria-hidden weight="bold" />
                      滞在
                    </ToggleButton>
                    <ToggleButton id="activities">
                      <ToggleButtonGroup.Separator />
                      <PathIcon aria-hidden weight="bold" />
                      移動
                    </ToggleButton>
                    <ToggleButton id="paths">
                      <ToggleButtonGroup.Separator />
                      <FootprintsIcon aria-hidden weight="bold" />
                      軌跡
                    </ToggleButton>
                  </ToggleButtonGroup>
                </Card.Header>
                <TimelineMap
                  entries={filtered}
                  layers={{
                    activities: layers.has("activities"),
                    paths: layers.has("paths"),
                    visits: layers.has("visits"),
                  }}
                />
              </Card>
            )}

            {view === "places" && (
              <div className="grid gap-4 md:grid-cols-2">
                <TopPlaces places={topPlaces} />
                <ActivityBreakdown byActivity={total.byActivity} />
              </div>
            )}

            {view === "trend" && (
              <Card>
                <Card.Header className="flex flex-row flex-wrap items-center justify-between gap-3">
                  <Card.Title className="text-lg font-bold">
                    {GRANULARITY_LABELS[granularity]}ごとの推移
                  </Card.Title>
                  <Tabs
                    variant="secondary"
                    selectedKey={metric}
                    onSelectionChange={(key) => {
                      setMetric(key === "stay" ? "stay" : "distance");
                    }}
                  >
                    <Tabs.ListContainer>
                      <Tabs.List aria-label="グラフの指標">
                        <Tabs.Tab id="distance">
                          移動距離
                          <Tabs.Indicator />
                        </Tabs.Tab>
                        <Tabs.Tab id="stay">
                          滞在時間
                          <Tabs.Indicator />
                        </Tabs.Tab>
                      </Tabs.List>
                    </Tabs.ListContainer>
                  </Tabs>
                </Card.Header>
                <Card.Content className="flex flex-col gap-4">
                  <PeriodChart periods={periods} granularity={granularity} metric={metric} />
                  <PeriodTable
                    periods={periods}
                    granularity={granularity}
                    onSelect={(key) => {
                      setRange(periodRange(key, granularity));
                    }}
                  />
                </Card.Content>
              </Card>
            )}

            {view === "export" && (
              <ExportPanel entries={dataset.entries} range={range} granularity={granularity} />
            )}
            <SectionNav items={NAV_ITEMS} current={view} />
          </>
        ) : (
          <FileLoader onLoad={handleLoad} />
        )}
      </main>
    </div>
  );
};
