import { useEffect, useMemo, useRef, useState } from "react";

import { CircleMarker, MapContainer, Polyline } from "react-leaflet";

import { BaseTileLayer } from "#/components/base-tile-layer";
import { activityColor } from "#/lib/timeline/labels";
import { stepCamera, targetCamera } from "#/lib/timeline/route";

import type { LatLng } from "#/lib/geo";
import type { Camera, Route, RoutePosition } from "#/lib/timeline/route";

import type { LatLngTuple, Map as LeafletMap } from "leaflet";

type Props = {
  route: Route;
  position: RoutePosition | undefined;
  clock: number;
  playbackMs: number;
  follow: boolean;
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

export const RouteReplayMap = ({ route, position, clock, playbackMs, follow }: Props) => {
  const [map, setMap] = useState<LeafletMap | null>(null);
  const cameraRef = useRef<{ camera: Camera; at: number }>(undefined);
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

  useEffect(() => {
    if (!map || !follow) {
      cameraRef.current = undefined;
      return;
    }
    const size = map.getSize();
    const target = targetCamera(route, clock, playbackMs, Math.min(size.x, size.y));
    if (target) {
      const now = performance.now();
      const previous = cameraRef.current;
      const camera = stepCamera(previous?.camera, target, now - (previous?.at ?? now));
      cameraRef.current = { at: now, camera };
      map.setView(toTuple(camera.center), camera.zoom, { animate: false });
    }
  }, [map, route, clock, playbackMs, follow]);

  return (
    <MapContainer
      ref={setMap}
      className="h-[62dvh] min-h-[360px] w-full"
      bounds={bounds}
      boundsOptions={{ maxZoom: 15, padding: [32, 32] }}
    >
      <BaseTileLayer />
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
