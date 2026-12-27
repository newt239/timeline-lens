import { useMemo } from "react";

import { CircleMarker, Polyline, Popup } from "react-leaflet";

import { ActivityIcon } from "#/components/activity-icon";
import { TimeRange } from "#/features/overview/time-range";
import { formatDistance } from "#/lib/date";
import { activityColor, activityLabel, SEMANTIC_LABELS } from "#/lib/timeline/labels";
import { activityTrack, alongGreatCircles, buildTrack } from "#/lib/timeline/route";

import type { LatLng } from "#/lib/geo";
import type { SemanticType, TimelineEntry } from "#/lib/timeline/types";

import type { LatLngTuple } from "leaflet";

type Props = {
  entries: TimelineEntry[];
  showVisits: boolean;
  showActivities: boolean;
  showPaths: boolean;
  visitColors: Record<SemanticType, string>;
};

const toTuple = (point: LatLng): LatLngTuple => [point.lat, point.lng];

export const DetailedLayers = ({
  entries,
  showVisits,
  showActivities,
  showPaths,
  visitColors,
}: Props) => {
  const track = useMemo(() => buildTrack(entries), [entries]);

  const activityLines = useMemo(
    () =>
      entries
        .filter((entry) => entry.kind === "activity")
        .map((activity) => {
          const recorded = activityTrack(activity, track);
          return {
            activity,
            isStraight: recorded.points.length <= 2,
            positions: alongGreatCircles(recorded).points.map(toTuple),
          };
        }),
    [entries, track],
  );

  return (
    <>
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
        activityLines.map(({ activity, isStraight, positions }) => (
          <Polyline
            key={`activity-${activity.start}-${activity.end}`}
            positions={positions}
            pathOptions={{
              color: activityColor(activity.activityType),
              dashArray: isStraight ? "8 8" : undefined,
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
                fillColor: visitColors[entry.semanticType],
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
    </>
  );
};
