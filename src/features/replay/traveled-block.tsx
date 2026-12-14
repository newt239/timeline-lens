import { memo, useMemo } from "react";

import { Polyline } from "react-leaflet";

import type { LatLng } from "#/lib/geo";

import type { LatLngTuple, PathOptions, Renderer } from "leaflet";

type Props = {
  runs: LatLng[][][];
  colors: string[];
  start: number;
  end: number;
  optionsOf: (color: string) => PathOptions;
  renderer: Renderer | undefined;
};

const toTuple = ({ lat, lng }: LatLng): LatLngTuple => [lat, lng];

export const groupRuns = (runs: LatLng[][][], colors: string[], start: number, end: number) => {
  const groups = new Map<string, LatLngTuple[][]>();
  for (let index = start; index < end; index += 1) {
    const color = colors[index] ?? "";
    const lines = groups.get(color) ?? [];
    for (const run of runs[index] ?? []) {
      lines.push(run.map(toTuple));
    }
    groups.set(color, lines);
  }
  return [...groups.entries()].map(([color, positions]) => ({ color, positions }));
};

export const TraveledBlock = memo(({ runs, colors, start, end, optionsOf, renderer }: Props) => {
  const groups = useMemo(() => groupRuns(runs, colors, start, end), [runs, colors, start, end]);
  return groups.map(({ color, positions }) => (
    <Polyline
      key={color}
      positions={positions}
      pathOptions={optionsOf(color)}
      renderer={renderer}
    />
  ));
});
