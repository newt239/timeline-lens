import { useMemo } from "react";

import { Pane, Polyline } from "react-leaflet";

import { buildGaps } from "#/lib/timeline/route";

import type { TimelineEntry } from "#/lib/timeline/types";

import type { LatLngTuple } from "leaflet";

const GAPS_PANE = { pointerEvents: "none", zIndex: 405 } as const;

const GAP_OPTIONS = {
  color: "#495057",
  dashArray: "2 8",
  interactive: false,
  lineCap: "round",
  opacity: 0.9,
  weight: 3,
} as const;

export const GapLines = ({ entries }: { entries: TimelineEntry[] }) => {
  const positions = useMemo(
    () =>
      buildGaps(entries).map(({ points }) => points.map(({ lat, lng }): LatLngTuple => [lat, lng])),
    [entries],
  );
  return (
    <Pane name="overview-gaps" style={GAPS_PANE}>
      <Polyline positions={positions} pathOptions={GAP_OPTIONS} />
    </Pane>
  );
};
