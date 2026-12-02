import { haversineMeters } from "#/lib/geo";
import { activityTrack, buildTrack } from "#/lib/timeline/track";

import type { LatLng } from "#/lib/geo";
import type { Track } from "#/lib/timeline/track";
import type { TimelineEntry } from "#/lib/timeline/types";

type RouteSegment = {
  activityType: string;
  points: LatLng[];
  times: number[];
  distances: number[];
};

export type Route = {
  segments: RouteSegment[];
  totalDistance: number;
};

export type RoutePosition = {
  segmentIndex: number;
  pointIndex: number;
  point: LatLng;
  time: number;
  activityType: string;
};

const PATH_ACTIVITY = "UNKNOWN";

const buildSegment = (
  activityType: string,
  { points, times }: Track,
  offset: number,
): RouteSegment => {
  const distances = [offset];
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    const step = previous && current ? haversineMeters(previous, current) : 0;
    distances.push((distances.at(-1) ?? offset) + step);
  }
  return { activityType, distances, points, times };
};

export const buildRoute = (entries: TimelineEntry[]): Route => {
  const track = buildTrack(entries);
  const activities = entries
    .filter((entry) => entry.kind === "activity")
    .toSorted((a, b) => a.start - b.start);
  const sources =
    activities.length > 0
      ? activities.map((activity) => ({
          activityType: activity.activityType,
          track: activityTrack(activity, track),
        }))
      : entries
          .filter((entry) => entry.kind === "path")
          .toSorted((a, b) => a.start - b.start)
          .map((path) => ({ activityType: PATH_ACTIVITY, track: path }));

  const segments: RouteSegment[] = [];
  let totalDistance = 0;
  for (const source of sources) {
    if (source.track.points.length >= 2) {
      const segment = buildSegment(source.activityType, source.track, totalDistance);
      segments.push(segment);
      totalDistance = segment.distances.at(-1) ?? totalDistance;
    }
  }
  return { segments, totalDistance };
};

const lastIndexAtOrBelow = (values: number[], target: number) => {
  let low = 0;
  let high = values.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((values[middle] ?? 0) <= target) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return low;
};

const segmentEnd = (segment: RouteSegment) => segment.distances.at(-1) ?? 0;

export const positionAt = (route: Route, distance: number): RoutePosition | undefined => {
  const { segments } = route;
  if (segments.length === 0) {
    return undefined;
  }
  const segmentIndex = Math.min(
    segments.length - 1,
    Math.max(
      0,
      segments.findIndex((segment) => segmentEnd(segment) >= distance),
    ),
  );
  const segment = segments[segmentIndex];
  if (!segment) {
    return undefined;
  }
  const clamped = Math.min(Math.max(distance, segment.distances[0] ?? 0), segmentEnd(segment));
  const pointIndex = lastIndexAtOrBelow(segment.distances, clamped);
  const from = segment.points[pointIndex];
  const to = segment.points[pointIndex + 1] ?? from;
  const fromDistance = segment.distances[pointIndex] ?? clamped;
  const toDistance = segment.distances[pointIndex + 1] ?? fromDistance;
  const fromTime = segment.times[pointIndex] ?? 0;
  const toTime = segment.times[pointIndex + 1] ?? fromTime;
  const ratio =
    toDistance > fromDistance ? (clamped - fromDistance) / (toDistance - fromDistance) : 0;
  if (!from || !to) {
    return undefined;
  }
  return {
    activityType: segment.activityType,
    point: {
      lat: from.lat + (to.lat - from.lat) * ratio,
      lng: from.lng + (to.lng - from.lng) * ratio,
    },
    pointIndex,
    segmentIndex,
    time: fromTime + (toTime - fromTime) * ratio,
  };
};
