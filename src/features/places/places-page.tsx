import { useMemo } from "react";

import { Card, Tabs } from "@heroui/react";

import { ActivityBreakdown } from "#/features/places/activity-breakdown";
import { PeriodChart } from "#/features/places/period-chart";
import { PeriodTable } from "#/features/places/period-table";
import { TopPlaces } from "#/features/places/top-places";
import { isWithinMonth, isWithinYear, periodRange } from "#/lib/date";
import { setSearchParams, useSearchParams } from "#/lib/router";
import { isInHomeZones } from "#/lib/timeline/home-zone";
import {
  aggregateByPeriod,
  aggregateDays,
  rankDayPlaces,
  rankPlaces,
  summarize,
  summarizeDays,
} from "#/lib/timeline/stats";

import type { DateRange, Granularity } from "#/lib/date";
import type { HomeZone } from "#/lib/timeline/home-zone";
import type { DayStats } from "#/lib/timeline/stats";
import type { TimelineEntry } from "#/lib/timeline/types";

const GRANULARITIES: { id: Granularity; label: string }[] = [
  { id: "day", label: "日" },
  { id: "week", label: "週" },
  { id: "month", label: "月" },
];

type Props = {
  entries?: TimelineEntry[];
  days?: DayStats[];
  hiddenZones: HomeZone[];
  range: DateRange;
};

const NO_DAYS: DayStats[] = [];

const defaultGranularity = (range: DateRange): Granularity =>
  isWithinMonth(range) ? "day" : isWithinYear(range) ? "week" : "month";

export const PlacesPage = ({ entries, days = NO_DAYS, hiddenZones, range }: Props) => {
  const params = useSearchParams();
  const unit = params.get("unit") ?? defaultGranularity(range);
  const granularity = GRANULARITIES.find((item) => item.id === unit) ?? GRANULARITIES[0]!;
  const metric = params.get("metric") === "stay" ? "stay" : "distance";
  const periods = useMemo(
    () =>
      entries ? aggregateByPeriod(entries, granularity.id) : aggregateDays(days, granularity.id),
    [entries, days, granularity.id],
  );
  const total = useMemo(
    () => (entries ? summarize(entries) : summarizeDays(days)),
    [entries, days],
  );
  const topPlaces = useMemo(
    () =>
      (entries ? rankPlaces(entries) : rankDayPlaces(days))
        .filter((place) => !isInHomeZones(place.location, hiddenZones))
        .slice(0, 5),
    [entries, days, hiddenZones],
  );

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
            key={granularity.id}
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
