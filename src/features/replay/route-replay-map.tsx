import { useEffect, useMemo, useState } from "react";

import { latLng } from "leaflet";
import { Circle, CircleMarker, MapContainer, Pane, Polyline } from "react-leaflet";

import { BaseTileLayer } from "#/components/base-tile-layer";
import { FitMapSize } from "#/components/fit-map-size";
import { lazyCanvas } from "#/features/replay/lazy-canvas";
import { groupRuns, TraveledBlock } from "#/features/replay/traveled-block";
import { routeCellSize, thinSequence } from "#/lib/thin";
import { planCameraPath } from "#/lib/timeline/camera";
import { activityColor } from "#/lib/timeline/labels";
import { drawnPoints } from "#/lib/timeline/route";

import type { LatLng } from "#/lib/geo";
import type { Camera } from "#/lib/timeline/camera";
import type { HomeZone } from "#/lib/timeline/home-zone";
import type { Playback, Route, RoutePosition } from "#/lib/timeline/route";

import type { LatLng as LeafletLatLng, LatLngTuple, Map as LeafletMap } from "leaflet";

type Props = {
  route: Route;
  playback: Playback;
  position: RoutePosition | undefined;
  progress: number;
  playbackMs: number;
  follow: boolean;
  isSteady: boolean;
  zoomOffset: number;
  isThinned: boolean;
  hiddenZones: HomeZone[];
};

type ViewMover = {
  _move: (center: LeafletLatLng, zoom: number) => unknown;
  _moveEnd: (zoomChanged: boolean) => unknown;
};

const moveCamera = (map: LeafletMap, { center, zoom }: Camera) => {
  const target = latLng(center.lat, center.lng);
  if (map.getZoom() !== zoom) {
    const mover = map as unknown as ViewMover;
    mover._move(target, zoom);
    mover._moveEnd(true);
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
const CASING_PANE = { zIndex: 405 };
const TRAVELED_PANE = { zIndex: 410 };
const RECENT_PANE = { zIndex: 415 };

const BLOCK_SEGMENTS = 100;

const BACKDROP_ZOOM = 3;

const CURRENT_PANE = { zIndex: 420 };

const HIDDEN_ZONE_PANE = { zIndex: 417 };

const HIDDEN_ZONE_OPTIONS = {
  color: "#495057",
  fillColor: "#868e96",
  fillOpacity: 0.45,
  interactive: false,
  opacity: 0.7,
  weight: 2,
};

const ACTIVE_ZONE_DASH = 14;
const ACTIVE_ZONE_DASH_MS = 120;

const activeZoneOptions = (elapsedMs: number) => ({
  ...HIDDEN_ZONE_OPTIONS,
  color: "#1971c2",
  dashArray: `${ACTIVE_ZONE_DASH} ${ACTIVE_ZONE_DASH}`,
  dashOffset: String(-((elapsedMs / ACTIVE_ZONE_DASH_MS) % 2) * ACTIVE_ZONE_DASH),
  fillColor: "#1971c2",
  fillOpacity: 0.3,
  opacity: 1,
  weight: 5,
});

const CASING_OPTIONS = { color: "#ffffff", interactive: false, opacity: 0.9, weight: 9 };

const MARKER_OPTIONS = {
  color: "#ffffff",
  fillColor: "#1971c2",
  fillOpacity: 1,
  interactive: false,
  weight: 3,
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

const thinnedRenderers = () => ({
  background: lazyCanvas("replay-background"),
  recent: lazyCanvas("replay-traveled-recent"),
  traveled: lazyCanvas("replay-traveled"),
});

export const RouteReplayMap = ({
  route,
  playback,
  position,
  progress,
  playbackMs,
  follow,
  isSteady,
  zoomOffset,
  isThinned,
  hiddenZones,
}: Props) => {
  const [map, setMap] = useState<LeafletMap | null>(null);
  const [zoom, setZoom] = useState<number>();
  const segmentIndex = position?.segmentIndex ?? 0;

  useEffect(() => {
    if (!map) {
      return;
    }
    const update = () => {
      const next = map.getZoom();
      if (Number.isInteger(next)) {
        setZoom(next);
      }
    };
    update();
    map.on("zoomend", update);
    return () => {
      map.off("zoomend", update);
    };
  }, [map]);

  const renderers = useMemo(() => (isThinned ? thinnedRenderers() : undefined), [isThinned]);
  const colors = useMemo(
    () => route.segments.map((segment) => activityColor(segment.activityType)),
    [route],
  );
  const runs = useMemo(() => {
    const lat = route.segments[0]?.points[0]?.lat ?? 0;
    return isThinned && zoom !== undefined
      ? thinSequence(route.segments.map(drawnPoints), colors, routeCellSize(zoom, lat))
      : undefined;
  }, [route, colors, isThinned, zoom]);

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
      isThinned
        ? groupRuns(runs ?? [], colors, 0, runs?.length ?? 0).map(({ color, positions }) => ({
            color,
            key: color,
            positions,
          }))
        : route.segments.map((segment, index) => ({
            color: colors[index] ?? "",
            key: String(index),
            positions: [drawnPoints(segment).map(toTuple)],
          })),
    [route, isThinned, runs, colors],
  );
  const completedEnd = position ? segmentIndex : 0;
  const recentStart = completedEnd - (completedEnd % BLOCK_SEGMENTS);
  const blockStarts = Array.from(
    { length: recentStart / BLOCK_SEGMENTS },
    (_, block) => block * BLOCK_SEGMENTS,
  );
  const completed = useMemo(
    () => (isThinned ? [] : background.slice(0, completedEnd)),
    [background, isThinned, completedEnd],
  );
  const current = route.segments[segmentIndex];
  const activeZone = position ? current?.hiddenZone : undefined;
  const currentPositions =
    position && current && activeZone === undefined
      ? [...current.points.slice(0, position.pointIndex + 1).map(toTuple), toTuple(position.point)]
      : NOT_TRAVELED;
  const currentColor = activityColor(current?.activityType ?? "UNKNOWN");
  const casing = useMemo(() => completed.flatMap(({ positions }) => positions), [completed]);

  const { x: width, y: height } = map?.getSize() ?? { x: 0, y: 0 };
  const cameraPath = useMemo(
    () =>
      planCameraPath(route, playback, playbackMs, {
        isSteady,
        viewport: { height, width },
        zoomOffset,
      }),
    [route, playback, playbackMs, isSteady, zoomOffset, width, height],
  );

  useEffect(() => {
    if (!map || !follow) {
      return;
    }
    const camera = cameraPath(progress);
    if (camera) {
      moveCamera(map, camera);
    }
  }, [map, cameraPath, progress, follow]);

  return (
    <MapContainer
      key={isThinned ? "thinned" : "detailed"}
      ref={setMap}
      className="size-full"
      bounds={bounds}
      boundsOptions={{ maxZoom: 15, padding: [32, 32] }}
      preferCanvas
      zoomControl={false}
    >
      <BaseTileLayer maxNativeZoom={BACKDROP_ZOOM} zIndex={0} />
      <BaseTileLayer />
      <FitMapSize />
      <Pane name="replay-background" style={BACKGROUND_PANE}>
        {background.map(({ color, key, positions }) => (
          <Polyline
            key={key}
            positions={positions}
            pathOptions={backgroundOptions(color)}
            renderer={renderers?.background}
          />
        ))}
      </Pane>
      <Pane name="replay-casing" style={CASING_PANE}>
        <Polyline positions={casing} pathOptions={CASING_OPTIONS} />
      </Pane>
      <Pane name="replay-traveled" style={TRAVELED_PANE}>
        {completed.map(({ color, key, positions }) => (
          <Polyline key={key} positions={positions} pathOptions={traveledOptions(color)} />
        ))}
        {runs &&
          blockStarts.map((start) => (
            <TraveledBlock
              key={`${zoom}-${start}`}
              runs={runs}
              colors={colors}
              start={start}
              end={start + BLOCK_SEGMENTS}
              optionsOf={traveledOptions}
              renderer={renderers?.traveled}
            />
          ))}
      </Pane>
      <Pane name="replay-traveled-recent" style={RECENT_PANE}>
        {runs && (
          <TraveledBlock
            key={`${zoom}-${recentStart}`}
            runs={runs}
            colors={colors}
            start={recentStart}
            end={completedEnd}
            optionsOf={traveledOptions}
            renderer={renderers?.recent}
          />
        )}
      </Pane>
      <Pane name="replay-hidden-zones" style={HIDDEN_ZONE_PANE}>
        {hiddenZones.map(({ center, radiusMeters }, index) => (
          <Circle
            key={`${center.lat},${center.lng}`}
            center={toTuple(center)}
            radius={radiusMeters}
            pathOptions={
              index === activeZone ? activeZoneOptions(progress * playbackMs) : HIDDEN_ZONE_OPTIONS
            }
          />
        ))}
      </Pane>
      <Pane name="replay-current" style={CURRENT_PANE}>
        <Polyline positions={currentPositions} pathOptions={CASING_OPTIONS} />
        <Polyline positions={currentPositions} pathOptions={traveledOptions(currentColor)} />
        {position && activeZone === undefined && (
          <CircleMarker center={toTuple(position.point)} radius={8} pathOptions={MARKER_OPTIONS} />
        )}
      </Pane>
    </MapContainer>
  );
};
