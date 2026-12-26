import { useMemo } from "react";

import { ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { FootprintsIcon, MapPinIcon, PathIcon } from "@phosphor-icons/react";

import { MapCard } from "#/components/map-card";
import { StatTiles } from "#/features/overview/stat-tiles";
import { TimelineMap } from "#/features/overview/timeline-map";
import { setSearchParams, useSearchParams } from "#/lib/router";
import { hideHomeZones } from "#/lib/timeline/home-zone";
import { summarize } from "#/lib/timeline/stats";

import type { HomeZone } from "#/lib/timeline/home-zone";
import type { TimelineEntry } from "#/lib/timeline/types";

type Props = { entries: TimelineEntry[]; hiddenZones: HomeZone[]; isDetailed: boolean };

export const OverviewPage = ({ entries, hiddenZones, isDetailed }: Props) => {
  const total = useMemo(() => summarize(entries), [entries]);
  const mapEntries = useMemo(() => hideHomeZones(entries, hiddenZones), [entries, hiddenZones]);
  const layersParam = useSearchParams().get("layers");
  const layers = new Set(layersParam === null ? ["visits", "activities"] : layersParam.split(","));

  return (
    <>
      <MapCard label="地図">
        <TimelineMap
          entries={mapEntries}
          isDetailed={isDetailed}
          showActivities={layers.has("activities")}
          showPaths={layers.has("paths")}
          showVisits={layers.has("visits")}
        />
        <div className="absolute top-3 right-3 z-[1000] rounded-3xl border border-default bg-overlay p-1 text-overlay-foreground shadow-overlay">
          <ToggleButtonGroup
            aria-label="表示する項目"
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
        </div>
      </MapCard>
      <StatTiles total={total} />
    </>
  );
};
