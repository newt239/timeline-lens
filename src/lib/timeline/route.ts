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

export type Camera = { center: LatLng; zoom: number };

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
  return { segments, totalClock, totalDistance };
};

const lerp = (from: number, to: number, ratio: number) => from + (to - from) * ratio;

export const positionAt = (route: Route, clock: number): RoutePosition | undefined => {
  const { segments } = route;
  const found = segments.findIndex((segment) => (segment.clocks.at(-1) ?? 0) >= clock);
  const segmentIndex = found === -1 ? segments.length - 1 : found;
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

export const zoomForSpan = (meters: number, lat: number, viewportPx: number) => {
  if (meters <= 0) {
    return 17;
  }
  const metersPerPixel = meters / (viewportPx * 0.45);
  const zoom = Math.log2((156_543.033_92 * Math.cos((lat * Math.PI) / 180)) / metersPerPixel);
  return Math.min(17, Math.max(4, zoom));
};

export const targetCamera = (
  route: Route,
  clock: number,
  playbackMs: number,
  viewportPx: number,
): Camera | undefined => {
  const position = positionAt(route, clock);
  if (!position) {
    return undefined;
  }
  const window = (route.totalClock * 800) / Math.max(1, playbackMs);
  let span = 0;
  for (let index = 0; index <= 8; index += 1) {
    const sampleClock = clock - window + (window * index) / 4;
    const sample = positionAt(route, Math.min(route.totalClock, Math.max(0, sampleClock)));
    if (sample) {
      span = Math.max(span, 2 * haversineMeters(position.point, sample.point));
    }
  }
  return { center: position.point, zoom: zoomForSpan(span, position.point.lat, viewportPx) };
};

export const stepCamera = (
  current: Camera | undefined,
  target: Camera,
  deltaMs: number,
): Camera => {
  if (!current) {
    return target;
  }
  const ratio = 1 - Math.exp(-Math.max(0, deltaMs) / 900);
  return { center: target.center, zoom: current.zoom + (target.zoom - current.zoom) * ratio };
};
