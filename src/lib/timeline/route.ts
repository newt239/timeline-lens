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
  clocks: number[];
};

export type Route = {
  segments: RouteSegment[];
  totalDistance: number;
  totalClock: number;
};

export type RoutePosition = {
  segmentIndex: number;
  pointIndex: number;
  point: LatLng;
  time: number;
  distance: number;
  activityType: string;
};

const MIN_SEGMENT_CLOCK_MS = 60_000;

const PATH_ACTIVITY = "UNKNOWN";

const buildSegment = (
  activityType: string,
  { points, times }: Track,
  distanceOffset: number,
  clockOffset: number,
): RouteSegment => {
  const distances = [distanceOffset];
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    const step = previous && current ? haversineMeters(previous, current) : 0;
    distances.push((distances.at(-1) ?? distanceOffset) + step);
  }
  const first = times[0] ?? 0;
  const span = (times.at(-1) ?? first) - first;
  const lastIndex = Math.max(1, points.length - 1);
  const clocks =
    span > 0
      ? times.map((time) => clockOffset + (time - first))
      : points.map((_, index) => clockOffset + (MIN_SEGMENT_CLOCK_MS * index) / lastIndex);
  return { activityType, clocks, distances, points, times };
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
  let totalClock = 0;
  for (const source of sources) {
    if (source.track.points.length >= 2) {
      const segment = buildSegment(source.activityType, source.track, totalDistance, totalClock);
      segments.push(segment);
      totalDistance = segment.distances.at(-1) ?? totalDistance;
      totalClock = segment.clocks.at(-1) ?? totalClock;
    }
  }
  return { segments, totalClock, totalDistance };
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

const segmentEnd = (segment: RouteSegment) => segment.clocks.at(-1) ?? 0;

const lerp = (from: number, to: number, ratio: number) => from + (to - from) * ratio;

export const positionAt = (route: Route, clock: number): RoutePosition | undefined => {
  const { segments } = route;
  const found = segments.findIndex((segment) => segmentEnd(segment) >= clock);
  const segmentIndex = found === -1 ? segments.length - 1 : found;
  const segment = segments[segmentIndex];
  if (!segment) {
    return undefined;
  }
  const clamped = Math.min(Math.max(clock, segment.clocks[0] ?? 0), segmentEnd(segment));
  const pointIndex = lastIndexAtOrBelow(segment.clocks, clamped);
  const from = segment.points[pointIndex];
  const to = segment.points[pointIndex + 1] ?? from;
  if (!from || !to) {
    return undefined;
  }
  const fromClock = segment.clocks[pointIndex] ?? clamped;
  const toClock = segment.clocks[pointIndex + 1] ?? fromClock;
  const ratio = toClock > fromClock ? (clamped - fromClock) / (toClock - fromClock) : 0;
  const fromDistance = segment.distances[pointIndex] ?? 0;
  const fromTime = segment.times[pointIndex] ?? 0;
  return {
    activityType: segment.activityType,
    distance: lerp(fromDistance, segment.distances[pointIndex + 1] ?? fromDistance, ratio),
    point: { lat: lerp(from.lat, to.lat, ratio), lng: lerp(from.lng, to.lng, ratio) },
    pointIndex,
    segmentIndex,
    time: lerp(fromTime, segment.times[pointIndex + 1] ?? fromTime, ratio),
  };
};
