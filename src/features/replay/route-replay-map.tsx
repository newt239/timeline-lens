import { useEffect, useMemo, useState } from "react";

import { latLng } from "leaflet";
import { CircleMarker, MapContainer, Polyline } from "react-leaflet";

import { BaseTileLayer } from "#/components/base-tile-layer";
import { FitMapSize } from "#/components/fit-map-size";
import { planCameraPath } from "#/lib/timeline/camera";
import { activityColor } from "#/lib/timeline/labels";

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

const CASING_OPTIONS = { color: "#ffffff", interactive: false, opacity: 0.9, weight: 9 };

const MARKER_OPTIONS = {
  color: "#ffffff",
  fillColor: "#1971c2",
  fillOpacity: 1,
  interactive: false,
  weight: 3,
};

export const RouteReplayMap = ({ route, pace, position, clock, playbackMs, follow }: Props) => {
  const [map, setMap] = useState<LeafletMap | null>(null);
  const segments = useMemo(
    () =>
      route.segments.map((segment) => {
        const color = activityColor(segment.activityType);
        return {
          background: { color, interactive: false, opacity: 0.3, weight: 3 },
          key: segment.clocks[0] ?? 0,
          latLngs: segment.points.map(toTuple),
          traveled: {
            color,
            interactive: false,
            lineCap: "round",
            lineJoin: "round",
            opacity: 1,
            weight: 5,
          } as const,
        };
      }),
    [route],
  );

  const bounds = useMemo(() => segments.flatMap((segment) => segment.latLngs), [segments]);

  const traveled = segments.map((segment, index) => ({
    key: segment.key,
    options: segment.traveled,
    positions:
      !position || index > position.segmentIndex
        ? NOT_TRAVELED
        : index < position.segmentIndex
          ? segment.latLngs
          : [...segment.latLngs.slice(0, position.pointIndex + 1), toTuple(position.point)],
  }));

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
      zoomControl={false}
    >
      <BaseTileLayer />
      <FitMapSize />
      {segments.map((segment) => (
        <Polyline key={segment.key} positions={segment.latLngs} pathOptions={segment.background} />
      ))}
      {traveled.map(({ key, positions }) => (
        <Polyline key={key} positions={positions} pathOptions={CASING_OPTIONS} />
      ))}
      {traveled.map(({ key, options, positions }) => (
        <Polyline key={key} positions={positions} pathOptions={options} />
      ))}
      {position && (
        <CircleMarker center={toTuple(position.point)} radius={8} pathOptions={MARKER_OPTIONS} />
      )}
    </MapContainer>
  );
};
