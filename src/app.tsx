import { useEffect, useMemo, useState } from "react";

import { Alert, Button, Card, Spinner, Tabs, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import {
  FootprintsIcon,
  MapPinIcon,
  MapTrifoldIcon,
  PathIcon,
  PlayCircleIcon,
  RobotIcon,
  SquaresFourIcon,
  TrashIcon,
} from "@phosphor-icons/react";

import { FileLoader } from "#/components/file-loader";
import { PageNav } from "#/components/page-nav";
import { PeriodChart } from "#/components/period-chart";
import { PeriodTable } from "#/components/period-table";
import { RangeControls } from "#/components/range-controls";
import { RawExportPanel } from "#/components/raw-export-panel";
import { RouteReplay } from "#/components/route-replay";
import { SiteFooter } from "#/components/site-footer";
import { StatTiles } from "#/components/stat-tiles";
import { TimelineMap } from "#/components/timeline-map";
import { ActivityBreakdown, TopPlaces } from "#/components/top-places";
import { periodRange, recentRange } from "#/lib/date";
import { usePathname } from "#/lib/router";
import { memorySource, storedSource } from "#/lib/timeline/dataset-source";
import { aggregateByPeriod, filterByRange, rankPlaces, summarize } from "#/lib/timeline/stats";
import { clearStoredDataset, loadDatasetMeta, saveDataset } from "#/lib/timeline/storage";

import type { LoadSource } from "#/components/file-loader";
import type { NavItem } from "#/components/page-nav";
import type { ChartMetric } from "#/components/period-chart";
import type { Granularity } from "#/lib/date";
import type { DatasetSource } from "#/lib/timeline/dataset-source";
import type { DateRange } from "#/lib/timeline/stats";
import type { StoredDataset } from "#/lib/timeline/storage";
import type { RawRecord } from "#/lib/timeline/types";

type RangeData = StoredDataset & { range: DateRange };

type LayerKey = "activities" | "paths" | "visits";

const GRANULARITY_LABELS: Record<Granularity, string> = { day: "日", month: "月", week: "週" };

const GRANULARITIES: Granularity[] = ["day", "week", "month"];

const isGranularity = (value: unknown): value is Granularity =>
  GRANULARITIES.some((item) => item === value);

const INITIAL_DAYS = 30;

const EMPTY_RECORDS: RawRecord[] = [];

const NAV_ITEMS: NavItem[] = [
  { icon: SquaresFourIcon, label: "概要", path: "/" },
  { icon: MapPinIcon, label: "場所", path: "/places" },
  { icon: PlayCircleIcon, label: "再生", path: "/replay" },
  { icon: RobotIcon, label: "出力", path: "/export" },
];

const resolvePage = (pathname: string) =>
  NAV_ITEMS.find((item) => item.path === pathname) ?? NAV_ITEMS[0];

export const App = () => {
  const pathname = usePathname();
  const page = resolvePage(pathname);
  const [dataset, setDataset] = useState<DatasetSource>();
  const [rangeData, setRangeData] = useState<RangeData>();
  const [isRestoring, setIsRestoring] = useState(true);
  const [storageError, setStorageError] = useState<string>();
  const [range, setRange] = useState<DateRange>({ from: "", to: "" });
  const [granularity, setGranularity] = useState<Granularity>("day");
  const [metric, setMetric] = useState<ChartMetric>("distance");
  const [layers, setLayers] = useState<Set<LayerKey>>(() => new Set(["visits", "activities"]));

  useEffect(() => {
    if (!dataset || !range.from || !range.to) {
      return;
    }
    let isActive = true;
    dataset
      .query(range)
      .then((data) => {
        if (isActive) {
          setRangeData({ ...data, range });
        }
      })
      .catch(() => {
        if (isActive) {
          setStorageError("保存したデータを読み出せませんでした。");
        }
      });
    return () => {
      isActive = false;
    };
  }, [dataset, range]);

  const entries = rangeData?.entries;
  const records = rangeData?.records ?? EMPTY_RECORDS;
  const filtered = useMemo(
    () => (entries && range.from && range.to ? filterByRange(entries, range) : []),
    [entries, range],
  );
  const periods = useMemo(() => aggregateByPeriod(filtered, granularity), [filtered, granularity]);
  const total = useMemo(() => summarize(periods), [periods]);
  const topPlaces = useMemo(() => rankPlaces(filtered).slice(0, 5), [filtered]);

  const showDataset = (source: DatasetSource) => {
    setRangeData(undefined);
    setDataset(source);
    setRange(recentRange(source.fullRange.from, source.fullRange.to, INITIAL_DAYS));
  };

  useEffect(() => {
    let isActive = true;
    loadDatasetMeta()
      .then((meta) => {
        if (isActive && meta) {
          showDataset(storedSource(meta));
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

  const handleLoad = (loaded: StoredDataset, source: LoadSource) => {
    setStorageError(undefined);
    showDataset(memorySource(loaded));
    if (source === "file") {
      saveDataset(loaded).catch(() => {
        setStorageError("端末に保存できませんでした。リロードすると読み込み直しが必要です。");
      });
    }
  };

  const handleClear = () => {
    setDataset(undefined);
    setRangeData(undefined);
    setStorageError(undefined);
    window.scrollTo({ top: 0 });
    clearStoredDataset().catch(() => {
      setStorageError("保存したデータを消去できませんでした。");
    });
  };

  return (
    <div className={`flex min-h-dvh flex-col ${dataset ? "pb-28 lg:pb-8 lg:pl-28" : ""}`}>
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4">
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
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 pb-16">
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
        ) : dataset && page ? (
          <>
            <h1 className="sr-only">{page.label}</h1>
            <RangeControls range={range} fullRange={dataset.fullRange} onRangeChange={setRange} />

            {page.path === "/" && (
              <>
                <StatTiles total={total} />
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
              </>
            )}

            {page.path === "/places" && (
              <>
                <div className="grid gap-4 md:grid-cols-2">
                  <TopPlaces places={topPlaces} />
                  <ActivityBreakdown byActivity={total.byActivity} />
                </div>
                <Card>
                  <Card.Header className="flex flex-row flex-wrap items-center justify-between gap-3">
                    <Card.Title className="text-lg font-bold">
                      {GRANULARITY_LABELS[granularity]}ごとの推移
                    </Card.Title>
                    <div className="flex flex-wrap items-center gap-2">
                      <Tabs
                        selectedKey={granularity}
                        onSelectionChange={(key) => {
                          if (isGranularity(key)) {
                            setGranularity(key);
                          }
                        }}
                      >
                        <Tabs.ListContainer>
                          <Tabs.List aria-label="集計単位">
                            {GRANULARITIES.map((item) => (
                              <Tabs.Tab key={item} id={item} className="px-4 font-bold">
                                {GRANULARITY_LABELS[item]}
                                <Tabs.Indicator />
                              </Tabs.Tab>
                            ))}
                          </Tabs.List>
                        </Tabs.ListContainer>
                      </Tabs>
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
                    </div>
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
              </>
            )}

            {page.path === "/replay" && (
              <RouteReplay key={`${range.from}:${range.to}`} entries={filtered} />
            )}

            {page.path === "/export" && <RawExportPanel records={records} range={range} />}

            <PageNav items={NAV_ITEMS} activePath={page.path} />
          </>
        ) : (
          <FileLoader onLoad={handleLoad} />
        )}
      </main>
      <SiteFooter />
    </div>
  );
};
