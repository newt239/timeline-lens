import { useMemo } from "react";

import { Card, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { FootprintsIcon, MapPinIcon, PathIcon } from "@phosphor-icons/react";

import { StatTiles } from "#/features/overview/stat-tiles";
import { TimelineMap } from "#/features/overview/timeline-map";
import { setSearchParams, useSearchParams } from "#/lib/router";
import { summarize } from "#/lib/timeline/stats";

import type { TimelineEntry } from "#/lib/timeline/types";

export const OverviewPage = ({ entries }: { entries: TimelineEntry[] }) => {
  const total = useMemo(() => summarize(entries), [entries]);
  const layersParam = useSearchParams().get("layers");
  const layers = new Set(layersParam === null ? ["visits", "activities"] : layersParam.split(","));

  return (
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
              setSearchParams({ layers: [...keys].join(",") });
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
          entries={entries}
          showActivities={layers.has("activities")}
          showPaths={layers.has("paths")}
          showVisits={layers.has("visits")}
        />
      </Card>
    </>
  );
};
