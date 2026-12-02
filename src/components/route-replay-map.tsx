import { useEffect, useMemo, useRef } from "react";

import { circleMarker, latLngBounds, polyline } from "leaflet";
import { MapContainer, useMap } from "react-leaflet";

import { BaseTileLayer } from "#/components/base-tile-layer";
import { activityColor } from "#/lib/timeline/labels";
import { positionAt } from "#/lib/timeline/route";

import type { Route } from "#/lib/timeline/route";

import type { CircleMarker, LatLngTuple, Polyline } from "leaflet";

type Props = {
  route: Route;
  distance: number;
  follow: boolean;
};

const toTuple = ({ lat, lng }: { lat: number; lng: number }): LatLngTuple => [lat, lng];

const ReplayLayers = ({ route, distance, follow }: Props) => {
  const map = useMap();
  const traveledRef = useRef<Polyline[]>([]);
  const casingRef = useRef<Polyline[]>([]);
  const lastSegmentRef = useRef(0);
  const markerRef = useRef<CircleMarker>(undefined);

  useEffect(() => {
    const background = route.segments.map((segment) =>
      polyline(segment.points.map(toTuple), {
        color: activityColor(segment.activityType),
        interactive: false,
        opacity: 0.3,
        weight: 3,
      }).addTo(map),
    );
    const casing = route.segments.map(() =>
      polyline([], { color: "#ffffff", interactive: false, opacity: 0.9, weight: 9 }).addTo(map),
    );
    const traveled = route.segments.map((segment) =>
      polyline([], {
        color: activityColor(segment.activityType),
        interactive: false,
        lineCap: "round",
        lineJoin: "round",
        opacity: 1,
        weight: 5,
      }).addTo(map),
    );
    const marker = circleMarker([0, 0], {
      color: "#ffffff",
      fillColor: "#1971c2",
      fillOpacity: 1,
      interactive: false,
      radius: 8,
      weight: 3,
    });
    traveledRef.current = traveled;
    casingRef.current = casing;
    lastSegmentRef.current = 0;
    markerRef.current = marker;
    const points = route.segments.flatMap((segment) => segment.points.map(toTuple));
    if (points.length > 0) {
      map.fitBounds(latLngBounds(points), { maxZoom: 15, padding: [32, 32] });
    }
    return () => {
      for (const layer of [...background, ...casing, ...traveled, marker]) {
        if (map.hasLayer(layer)) {
          layer.remove();
        }
      }
    };
  }, [map, route]);

  useEffect(() => {
    const position = positionAt(route, distance);
    const marker = markerRef.current;
    if (!position || !marker) {
      return;
    }
    const low = Math.min(lastSegmentRef.current, position.segmentIndex);
    const high = Math.max(lastSegmentRef.current, position.segmentIndex);
    lastSegmentRef.current = position.segmentIndex;
    for (let index = low; index <= high; index += 1) {
      const segment = route.segments[index];
      if (!segment) {
        continue;
      }
      const latLngs =
        index < position.segmentIndex
          ? segment.points.map((point) => toTuple(point))
          : index > position.segmentIndex
            ? []
            : [
                ...segment.points.slice(0, position.pointIndex + 1).map((point) => toTuple(point)),
                toTuple(position.point),
              ];
      traveledRef.current[index]?.setLatLngs(latLngs);
      casingRef.current[index]?.setLatLngs(latLngs);
    }
    marker.setLatLng(toTuple(position.point));
    if (!map.hasLayer(marker)) {
      marker.addTo(map);
    }
    if (follow) {
      map.setView(marker.getLatLng(), map.getZoom(), { animate: false });
    }
  }, [map, route, distance, follow]);

  return null;
};

export const RouteReplayMap = ({ route, distance, follow }: Props) => {
  const center = useMemo<LatLngTuple>(() => {
    const first = route.segments[0]?.points[0];
    return first ? toTuple(first) : [35.681, 139.767];
  }, [route]);
  return (
    <MapContainer className="h-[62dvh] min-h-[360px] w-full" center={center} zoom={12}>
      <BaseTileLayer />
      <ReplayLayers route={route} distance={distance} follow={follow} />
    </MapContainer>
  );
};
