import { useEffect, useMemo } from "react";

import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, useMap } from "react-leaflet";

import { formatDistance, formatDuration, formatDate, formatTime } from "#/lib/date";
import { activityColor, activityLabel } from "#/lib/timeline/labels";

import type { LatLng } from "#/lib/geo";
import type { TimelineEntry } from "#/lib/timeline/types";

import type { LatLngBoundsExpression, LatLngTuple } from "leaflet";

type Layers = { visits: boolean; activities: boolean; paths: boolean };

type Props = {
  entries: TimelineEntry[];
  layers: Layers;
};

const MAX_PATH_POINTS = 20_000;

const toTuple = (point: LatLng): LatLngTuple => [point.lat, point.lng];

const FitBounds = ({ bounds }: { bounds: LatLngBoundsExpression | undefined }) => {
  const map = useMap();
  useEffect(() => {
    if (bounds) {
      map.fitBounds(bounds, { maxZoom: 15, padding: [24, 24] });
    }
  }, [map, bounds]);
  return null;
};

const describeRange = (start: number, end: number) =>
  `${formatDate(start)} ${formatTime(start)}〜${formatTime(end)} (${formatDuration(end - start)})`;

export const TimelineMap = ({ entries, layers }: Props) => {
  const bounds = useMemo<LatLngBoundsExpression | undefined>(() => {
    let minLat = 90;
    let maxLat = -90;
    let minLng = 180;
    let maxLng = -180;
    for (const entry of entries) {
      const points =
        entry.kind === "visit"
          ? [entry.location]
          : entry.kind === "activity"
            ? [entry.from, entry.to]
            : entry.points;
      for (const point of points) {
        minLat = Math.min(minLat, point.lat);
        maxLat = Math.max(maxLat, point.lat);
        minLng = Math.min(minLng, point.lng);
        maxLng = Math.max(maxLng, point.lng);
      }
    }
    return minLat > maxLat
      ? undefined
      : [
          [minLat, minLng],
          [maxLat, maxLng],
        ];
  }, [entries]);

  const pathStep = useMemo(() => {
    const total = entries.reduce(
      (sum, entry) => sum + (entry.kind === "path" ? entry.points.length : 0),
      0,
    );
    return Math.max(1, Math.ceil(total / MAX_PATH_POINTS));
  }, [entries]);

  return (
    <MapContainer
      className="h-[62dvh] min-h-[360px] w-full"
      center={[35.681, 139.767]}
      zoom={11}
      preferCanvas
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
      />
      <FitBounds bounds={bounds} />
      {layers.paths &&
        entries.map((entry) =>
          entry.kind === "path" ? (
            <Polyline
              key={`path-${entry.start}-${entry.end}`}
              positions={entry.points
                .filter((_, index) => index % pathStep === 0)
                .map((point) => toTuple(point))}
              pathOptions={{ color: "#495057", opacity: 0.5, weight: 2 }}
            />
          ) : null,
        )}
      {layers.activities &&
        entries.map((entry) =>
          entry.kind === "activity" ? (
            <Polyline
              key={`activity-${entry.start}-${entry.end}`}
              positions={[entry.from, ...entry.path, entry.to].map((point) => toTuple(point))}
              pathOptions={{
                color: activityColor(entry.activityType),
                dashArray: entry.path.length === 0 ? "6 6" : undefined,
                opacity: 0.8,
                weight: 3,
              }}
            >
              <Popup>
                <b>{activityLabel(entry.activityType)}</b> {formatDistance(entry.distanceMeters)}
                <br />
                {describeRange(entry.start, entry.end)}
              </Popup>
            </Polyline>
          ) : null,
        )}
      {layers.visits &&
        entries.map((entry) =>
          entry.kind === "visit" ? (
            <CircleMarker
              key={`visit-${entry.start}-${entry.end}`}
              center={toTuple(entry.location)}
              radius={Math.min(14, 4 + Math.sqrt((entry.end - entry.start) / 3_600_000) * 2)}
              pathOptions={{
                color:
                  entry.semanticType === "HOME"
                    ? "#e8590c"
                    : entry.semanticType === "WORK"
                      ? "#7048e8"
                      : "#1971c2",
                fillOpacity: 0.5,
                weight: 1,
              }}
            >
              <Popup>
                <b>
                  {entry.name ??
                    (entry.semanticType === "HOME"
                      ? "自宅"
                      : entry.semanticType === "WORK"
                        ? "職場"
                        : "滞在")}
                </b>
                {entry.address && (
                  <>
                    <br />
                    {entry.address}
                  </>
                )}
                <br />
                {describeRange(entry.start, entry.end)}
              </Popup>
            </CircleMarker>
          ) : null,
        )}
    </MapContainer>
  );
};
