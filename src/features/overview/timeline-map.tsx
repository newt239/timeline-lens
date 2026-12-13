import { useMemo } from "react";

import { canvas } from "leaflet";
import { CircleMarker, MapContainer, Polyline, Popup } from "react-leaflet";

import { ActivityIcon } from "#/components/activity-icon";
import { BaseTileLayer } from "#/components/base-tile-layer";
import { FitMapSize } from "#/components/fit-map-size";
import { MapZoomButtons } from "#/components/map-zoom-buttons";
import { TimeRange } from "#/features/overview/time-range";
import { formatDistance } from "#/lib/date";
import { activityColor, activityLabel, SEMANTIC_LABELS } from "#/lib/timeline/labels";
import { activityTrack, buildTrack } from "#/lib/timeline/route";

import type { LatLng } from "#/lib/geo";
import type { SemanticType, TimelineEntry } from "#/lib/timeline/types";

import type { LatLngTuple } from "leaflet";

type Props = {
  entries: TimelineEntry[];
  showVisits: boolean;
  showActivities: boolean;
  showPaths: boolean;
};

const toTuple = (point: LatLng): LatLngTuple => [point.lat, point.lng];

const VISIT_COLORS: Record<SemanticType, string> = {
  HOME: "#e8590c",
  OTHER: "#1971c2",
  WORK: "#7048e8",
};

export const TimelineMap = ({ entries, showVisits, showActivities, showPaths }: Props) => {
  const renderer = useMemo(() => canvas({ tolerance: 8 }), []);
  const track = useMemo(() => buildTrack(entries), [entries]);

  const activityLines = useMemo(
    () =>
      entries
        .filter((entry) => entry.kind === "activity")
        .map((activity) => ({
          activity,
          positions: activityTrack(activity, track).points.map(toTuple),
        })),
    [entries, track],
  );

  const bounds = useMemo(() => {
    let minLat = 90;
    let maxLat = -90;
    let minLng = 180;
    let maxLng = -180;
    const include = (point: LatLng) => {
      minLat = Math.min(minLat, point.lat);
      maxLat = Math.max(maxLat, point.lat);
      minLng = Math.min(minLng, point.lng);
      maxLng = Math.max(maxLng, point.lng);
    };
    for (const entry of entries) {
      if (entry.kind === "visit") {
        include(entry.location);
      } else if (entry.kind === "activity") {
        include(entry.from);
        include(entry.to);
      }
    }
    for (const point of track.points) {
      include(point);
    }
    return minLat > maxLat
      ? undefined
      : ([
          [minLat, minLng],
          [maxLat, maxLng],
        ] satisfies LatLngTuple[]);
  }, [entries, track]);

  return (
    <MapContainer
      key={bounds?.join("/")}
      className="size-full"
      {...(bounds
        ? { bounds, boundsOptions: { maxZoom: 15, padding: [24, 24] } }
        : { center: [35.681, 139.767], zoom: 11 })}
      renderer={renderer}
      zoomControl={false}
    >
      <BaseTileLayer />
      <FitMapSize />
      <MapZoomButtons />
      {showPaths &&
        entries.map((entry) =>
          entry.kind === "path" ? (
            <Polyline
              key={`path-${entry.start}-${entry.end}`}
              positions={entry.points.map(toTuple)}
              pathOptions={{ color: "#343a40", interactive: false, opacity: 0.55, weight: 2.5 }}
            />
          ) : null,
        )}
      {showActivities &&
        activityLines.map(({ activity, positions }) => (
          <Polyline
            key={`activity-casing-${activity.start}-${activity.end}`}
            positions={positions}
            pathOptions={{ color: "#ffffff", interactive: false, opacity: 0.9, weight: 8 }}
          />
        ))}
      {showActivities &&
        activityLines.map(({ activity, positions }) => (
          <Polyline
            key={`activity-${activity.start}-${activity.end}`}
            positions={positions}
            pathOptions={{
              color: activityColor(activity.activityType),
              dashArray: positions.length <= 2 ? "8 8" : undefined,
              lineCap: "round",
              lineJoin: "round",
              opacity: 1,
              weight: 4.5,
            }}
          >
            <Popup>
              <div className="flex flex-col gap-1.5">
                <p className="flex items-center gap-2 text-base font-bold">
                  <ActivityIcon type={activity.activityType} className="size-5" />
                  {activityLabel(activity.activityType)}
                  <span className="ml-auto tabular-nums">
                    {formatDistance(activity.distanceMeters)}
                  </span>
                </p>
                <TimeRange start={activity.start} end={activity.end} />
              </div>
            </Popup>
          </Polyline>
        ))}
      {showVisits &&
        entries.map((entry) =>
          entry.kind === "visit" ? (
            <CircleMarker
              key={`visit-${entry.start}-${entry.end}`}
              center={toTuple(entry.location)}
              radius={Math.min(13, 6 + Math.sqrt((entry.end - entry.start) / 3_600_000) * 2)}
              pathOptions={{
                color: "#ffffff",
                fillColor: VISIT_COLORS[entry.semanticType],
                fillOpacity: 0.95,
                opacity: 1,
                weight: 2.5,
              }}
            >
              <Popup>
                <div className="flex flex-col gap-1.5">
                  <p className="text-base font-bold">
                    {entry.name ?? SEMANTIC_LABELS[entry.semanticType] ?? "滞在"}
                  </p>
                  {entry.address && <p>{entry.address}</p>}
                  <TimeRange start={entry.start} end={entry.end} />
                </div>
              </Popup>
            </CircleMarker>
          ) : null,
        )}
    </MapContainer>
  );
};
