import { useMemo } from "react";

import { Card, Tabs } from "@heroui/react";

import { ActivityBreakdown } from "#/features/places/activity-breakdown";
import { PeriodChart } from "#/features/places/period-chart";
import { PeriodTable } from "#/features/places/period-table";
import { TopPlaces } from "#/features/places/top-places";
import { periodRange } from "#/lib/date";
import { setSearchParams, useSearchParams } from "#/lib/router";
import { aggregateByPeriod, rankPlaces, summarize } from "#/lib/timeline/stats";

import type { Granularity } from "#/lib/date";
import type { TimelineEntry } from "#/lib/timeline/types";

const GRANULARITIES: { id: Granularity; label: string }[] = [
  { id: "day", label: "日" },
  { id: "week", label: "週" },
  { id: "month", label: "月" },
];

export const PlacesPage = ({ entries }: { entries: TimelineEntry[] }) => {
  const params = useSearchParams();
  const granularity =
    GRANULARITIES.find((item) => item.id === params.get("unit")) ?? GRANULARITIES[0]!;
  const metric = params.get("metric") === "stay" ? "stay" : "distance";
  const periods = useMemo(
    () => aggregateByPeriod(entries, granularity.id),
    [entries, granularity.id],
  );
  const total = useMemo(() => summarize(entries), [entries]);
  const topPlaces = useMemo(() => rankPlaces(entries).slice(0, 5), [entries]);

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <TopPlaces places={topPlaces} />
        <ActivityBreakdown byActivity={total.byActivity} />
      </div>
      <Card>
        <Card.Header className="flex flex-row flex-wrap items-center justify-between gap-3">
          <Card.Title className="text-lg font-bold">{granularity.label}ごとの推移</Card.Title>
          <div className="flex flex-wrap items-center gap-2">
            <Tabs
              selectedKey={granularity.id}
              onSelectionChange={(key) => {
                setSearchParams({ unit: String(key) });
              }}
            >
              <Tabs.ListContainer>
                <Tabs.List aria-label="集計単位">
                  {GRANULARITIES.map((item) => (
                    <Tabs.Tab key={item.id} id={item.id} className="px-4 font-bold">
                      {item.label}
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
                setSearchParams({ metric: String(key) });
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
          <PeriodChart periods={periods} granularity={granularity.id} metric={metric} />
          <PeriodTable
            periods={periods}
            granularity={granularity.id}
            onSelect={(key) => {
              setSearchParams(periodRange(key, granularity.id));
            }}
          />
        </Card.Content>
      </Card>
    </>
  );
};
