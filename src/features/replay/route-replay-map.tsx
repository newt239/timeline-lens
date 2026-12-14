import { useEffect, useMemo, useState } from "react";

import { latLng } from "leaflet";
import { CircleMarker, MapContainer, Pane, Polyline } from "react-leaflet";

import { BaseTileLayer } from "#/components/base-tile-layer";
import { FitMapSize } from "#/components/fit-map-size";
import { planCameraPath } from "#/lib/timeline/camera";
import { activityColor } from "#/lib/timeline/labels";
import { routeWindow } from "#/lib/timeline/route";

import type { LatLng } from "#/lib/geo";
import type { Camera } from "#/lib/timeline/camera";
import type { Pace, Route, RoutePosition } from "#/lib/timeline/route";

import type { LatLngTuple, Map as LeafletMap } from "leaflet";

type Props = {
  route: Route;
  pace: Pace;
  position: RoutePosition | undefined;
  clock: number;
  playbackMs: number;
  follow: boolean;
  windowPoints: number;
};

const moveCamera = (map: LeafletMap, { center, zoom }: Camera) => {
  const target = latLng(center.lat, center.lng);
  if (map.getZoom() !== zoom) {
    map.setView(target, zoom, { animate: false });
    return;
  }
  const offset = map.latLngToContainerPoint(target).subtract(map.getSize().divideBy(2)).round();
  if (offset.x !== 0 || offset.y !== 0) {
    map.panBy(offset, { animate: false });
  }
};

const toTuple = ({ lat, lng }: LatLng): LatLngTuple => [lat, lng];

const NOT_TRAVELED: LatLngTuple[] = [];

const BACKGROUND_PANE = { zIndex: 400 };
const TRAVELED_PANE = { zIndex: 410 };
const CURRENT_PANE = { zIndex: 420 };

const CASING_OPTIONS = { color: "#ffffff", interactive: false, opacity: 0.9, weight: 9 };

const MARKER_OPTIONS = {
  color: "#ffffff",
  fillColor: "#1971c2",
  fillOpacity: 1,
  interactive: false,
  weight: 3,
};

const groupByColor = (route: Route, first: number, last: number) => {
  const groups = new Map<string, LatLngTuple[][]>();
  for (let index = first; index <= last; index += 1) {
    const segment = route.segments[index];
    if (segment) {
      const color = activityColor(segment.activityType);
      const lines = groups.get(color) ?? [];
      lines.push(segment.points.map(toTuple));
      groups.set(color, lines);
    }
  }
  return [...groups.entries()].map(([color, positions]) => ({ color, positions }));
};

const memoByColor = <T,>(create: (color: string) => T) => {
  const cache = new Map<string, T>();
  return (color: string) => {
    const cached = cache.get(color);
    if (cached) {
      return cached;
    }
    const created = create(color);
    cache.set(color, created);
    return created;
  };
};

const backgroundOptions = memoByColor((color) => ({
  color,
  interactive: false,
  opacity: 0.3,
  weight: 3,
}));

const traveledOptions = memoByColor(
  (color) =>
    ({
      color,
      interactive: false,
      lineCap: "round",
      lineJoin: "round",
      opacity: 1,
      weight: 5,
    }) as const,
);

export const RouteReplayMap = ({
  route,
  pace,
  position,
  clock,
  playbackMs,
  follow,
  windowPoints,
}: Props) => {
  const [map, setMap] = useState<LeafletMap | null>(null);
  const segmentIndex = position?.segmentIndex ?? 0;
  const { first, last } = routeWindow(route, segmentIndex, windowPoints);

  const bounds = useMemo(
    () =>
      route.segments.flatMap((segment) =>
        segment.points.length > 0
          ? [toTuple(segment.points[0]!), toTuple(segment.points.at(-1)!)]
          : [],
      ),
    [route],
  );

  const background = useMemo(
    () =>
      route.segments.slice(first, last + 1).map((segment, index) => ({
        color: activityColor(segment.activityType),
        key: first + index,
        positions: segment.points.map(toTuple),
      })),
    [route, first, last],
  );
  const hasPosition = position !== undefined;
  const completed = useMemo(
    () => (hasPosition ? groupByColor(route, first, segmentIndex - 1) : []),
    [route, first, segmentIndex, hasPosition],
  );
  const current = route.segments[segmentIndex];
  const currentPositions =
    position && current
      ? [...current.points.slice(0, position.pointIndex + 1).map(toTuple), toTuple(position.point)]
      : NOT_TRAVELED;
  const currentColor = activityColor(current?.activityType ?? "UNKNOWN");
  const casing = useMemo(() => completed.flatMap(({ positions }) => positions), [completed]);

  const viewportPx = map ? Math.min(map.getSize().x, map.getSize().y) : 0;
  const cameraPath = useMemo(
    () => planCameraPath(route, pace, playbackMs, viewportPx),
    [route, pace, playbackMs, viewportPx],
  );

  useEffect(() => {
    if (!map || !follow) {
      return;
    }
    const camera = cameraPath(clock);
    if (camera) {
      moveCamera(map, camera);
    }
  }, [map, cameraPath, clock, follow]);

  return (
    <MapContainer
      ref={setMap}
      className="size-full"
      bounds={bounds}
      boundsOptions={{ maxZoom: 15, padding: [32, 32] }}
      preferCanvas
      zoomControl={false}
    >
      <BaseTileLayer />
      <FitMapSize />
      <Pane name="replay-background" style={BACKGROUND_PANE}>
        {background.map(({ color, key, positions }) => (
          <Polyline key={key} positions={positions} pathOptions={backgroundOptions(color)} />
        ))}
      </Pane>
      <Pane name="replay-traveled" style={TRAVELED_PANE}>
        <Polyline positions={casing} pathOptions={CASING_OPTIONS} />
        {completed.map(({ color, positions }) => (
          <Polyline key={color} positions={positions} pathOptions={traveledOptions(color)} />
        ))}
      </Pane>
      <Pane name="replay-current" style={CURRENT_PANE}>
        <Polyline positions={currentPositions} pathOptions={CASING_OPTIONS} />
        <Polyline positions={currentPositions} pathOptions={traveledOptions(currentColor)} />
        {position && (
          <CircleMarker center={toTuple(position.point)} radius={8} pathOptions={MARKER_OPTIONS} />
        )}
      </Pane>
    </MapContainer>
  );
};
