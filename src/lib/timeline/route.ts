import { haversineMeters } from "#/lib/geo";

import type { LatLng } from "#/lib/geo";
import type { Activity, TimelineEntry } from "#/lib/timeline/types";

type Track = { points: LatLng[]; times: number[] };

type RouteSegment = Track & {
  activityType: string;
  distances: number[];
  clocks: number[];
};

export type Route = {
  segments: RouteSegment[];
  segmentEnds: number[];
  pointOffsets: number[];
  totalDistance: number;
  totalClock: number;
};

export type RouteWindow = { first: number; last: number };

export type RoutePosition = {
  segmentIndex: number;
  pointIndex: number;
  point: LatLng;
  time: number;
  distance: number;
  activityType: string;
};

const firstIndexAtOrAbove = (values: number[], target: number) => {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if ((values[middle] ?? 0) < target) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
};

export const buildTrack = (entries: TimelineEntry[]): Track => {
  const fixes = entries
    .flatMap((entry) =>
      entry.kind === "path"
        ? entry.points.map((point, index) => ({ point, time: entry.times[index] ?? entry.start }))
        : [],
    )
    .toSorted((a, b) => a.time - b.time);
  return { points: fixes.map((fix) => fix.point), times: fixes.map((fix) => fix.time) };
};

export const activityTrack = (activity: Activity, track: Track): Track => {
  if (activity.path.length > 0) {
    const points = [activity.from, ...activity.path, activity.to];
    const last = points.length - 1;
    return {
      points,
      times: points.map(
        (_, index) => activity.start + ((activity.end - activity.start) * index) / last,
      ),
    };
  }
  const from = firstIndexAtOrAbove(track.times, activity.start);
  const to = firstIndexAtOrAbove(track.times, activity.end + 1);
  return {
    points: [activity.from, ...track.points.slice(from, to), activity.to],
    times: [activity.start, ...track.times.slice(from, to), activity.end],
  };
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
          .map((path) => ({ activityType: "UNKNOWN", track: path }));

  const segments: RouteSegment[] = [];
  let totalDistance = 0;
  let totalClock = 0;
  for (const {
    activityType,
    track: { points, times },
  } of sources) {
    if (points.length < 2) {
      continue;
    }
    const distances = [totalDistance];
    for (let index = 1; index < points.length; index += 1) {
      distances.push(distances[index - 1]! + haversineMeters(points[index - 1]!, points[index]!));
    }
    const first = times[0] ?? 0;
    const span = (times.at(-1) ?? first) - first;
    const clockOffset = totalClock;
    const clocks =
      span > 0
        ? times.map((time) => clockOffset + (time - first))
        : points.map((_, index) => clockOffset + (60_000 * index) / (points.length - 1));
    segments.push({ activityType, clocks, distances, points, times });
    totalDistance = distances.at(-1) ?? totalDistance;
    totalClock = clocks.at(-1) ?? totalClock;
  }
  const pointOffsets = [0];
  for (const segment of segments) {
    pointOffsets.push((pointOffsets.at(-1) ?? 0) + segment.points.length);
  }
  return {
    pointOffsets,
    segmentEnds: segments.map((segment) => segment.clocks.at(-1) ?? 0),
    segments,
    totalClock,
    totalDistance,
  };
};

export const WINDOW_POINTS = 8000;
const WINDOW_BUCKETS_BEHIND = 3;
const WINDOW_BUCKETS_AHEAD = 1;

const lastIndexAtOrBelow = (values: number[], target: number) =>
  firstIndexAtOrAbove(values, target + 1) - 1;

export const routeWindow = (
  route: Route,
  segmentIndex: number,
  windowPoints = WINDOW_POINTS,
): RouteWindow => {
  const { pointOffsets, segments } = route;
  const total = pointOffsets.at(-1) ?? 0;
  if (total <= windowPoints) {
    return { first: 0, last: segments.length - 1 };
  }
  const bucketPoints = windowPoints / (WINDOW_BUCKETS_BEHIND + WINDOW_BUCKETS_AHEAD + 1);
  const bucket = Math.floor((pointOffsets[segmentIndex] ?? 0) / bucketPoints);
  const fromPoint = (bucket - WINDOW_BUCKETS_BEHIND) * bucketPoints;
  const toPoint = (bucket + WINDOW_BUCKETS_AHEAD + 1) * bucketPoints;
  return {
    first: Math.max(0, lastIndexAtOrBelow(pointOffsets, fromPoint)),
    last: Math.min(segments.length - 1, firstIndexAtOrAbove(pointOffsets, toPoint) - 1),
  };
};

const lerp = (from: number, to: number, ratio: number) => from + (to - from) * ratio;

export const positionAt = (route: Route, clock: number): RoutePosition | undefined => {
  const { segments } = route;
  const segmentIndex = Math.min(segments.length - 1, firstIndexAtOrAbove(route.segmentEnds, clock));
  const segment = segments[segmentIndex];
  if (!segment) {
    return undefined;
  }
  const clamped = Math.min(Math.max(clock, segment.clocks[0] ?? 0), segment.clocks.at(-1) ?? 0);
  let pointIndex = 0;
  let high = segment.clocks.length - 1;
  while (pointIndex < high) {
    const middle = Math.ceil((pointIndex + high) / 2);
    if ((segment.clocks[middle] ?? 0) <= clamped) {
      pointIndex = middle;
    } else {
      high = middle - 1;
    }
  }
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

const TIME_WEIGHT = 0.1;

export type Pace = (progress: number) => number;

export const planPace = (route: Route): Pace => {
  const clocks = route.segments.flatMap((segment) => segment.clocks);
  const distances = route.segments.flatMap((segment) => segment.distances);
  const distanceWeight = route.totalDistance > 0 ? 1 - TIME_WEIGHT : 0;
  const progresses = clocks.map(
    (clock, index) =>
      (1 - distanceWeight) * (clock / Math.max(1, route.totalClock)) +
      distanceWeight * ((distances[index] ?? 0) / Math.max(1, route.totalDistance)),
  );
  return (progress) => {
    const target = Math.min(1, Math.max(0, progress));
    const index = firstIndexAtOrAbove(progresses, target);
    const toProgress = progresses[index];
    const fromProgress = progresses[index - 1];
    if (toProgress === undefined) {
      return route.totalClock;
    }
    if (fromProgress === undefined || toProgress <= fromProgress) {
      return clocks[index] ?? 0;
    }
    return lerp(
      clocks[index - 1] ?? 0,
      clocks[index] ?? 0,
      (target - fromProgress) / (toProgress - fromProgress),
    );
  };
};
