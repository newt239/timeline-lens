import { haversineMeters } from "#/lib/geo";

import type { LatLng } from "#/lib/geo";
import type { Activity, TimelineEntry } from "#/lib/timeline/types";

type Track = { points: LatLng[]; times: number[] };

export type RouteSegment = Track & {
  activityType: string;
  distances: number[];
  clocks: number[];
};

export type Route = {
  segments: RouteSegment[];
  segmentEnds: number[];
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
  return {
    segmentEnds: segments.map((segment) => segment.clocks.at(-1) ?? 0),
    segments,
    totalClock,
    totalDistance,
  };
};

const BASE_PLAYBACK_MS = 60_000;
const DAY_MS = 86_400_000;
const BASE_SPAN_DAYS = 31;

const baseDuration = (route: Route) => {
  const first = route.segments[0]?.times[0] ?? 0;
  const last = route.segments.at(-1)?.times.at(-1) ?? first;
  const days = (last - first) / DAY_MS;
  return BASE_PLAYBACK_MS * Math.max(1, Math.sqrt(days / BASE_SPAN_DAYS));
};

const recordedDays = (route: Route) =>
  new Set(route.segments.map(({ times }) => Math.floor((times[0] ?? 0) / DAY_MS))).size;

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

export type Playback = { durationMs: number; pace: Pace; segmentStarts: number[] };

const LONG_FLIGHT_METERS = 2_000_000;
const LONG_FLIGHT_MS = 3000;
const MIN_DURATION_RATIO = 0.5;
const FLIGHT_RAMP_MS = 1000;

export const isFlight = (segment: RouteSegment) => segment.activityType === "FLYING";

export const isLongFlight = (segment: RouteSegment) =>
  isFlight(segment) &&
  (segment.distances.at(-1) ?? 0) - (segment.distances[0] ?? 0) >= LONG_FLIGHT_METERS;

const easeFlight = (elapsed: number, duration: number) => {
  const ramp = Math.min(FLIGHT_RAMP_MS, duration / 2);
  const remaining = duration - elapsed;
  let traveled = elapsed - ramp / 2;
  if (elapsed < ramp) {
    traveled = elapsed ** 2 / (2 * ramp);
  } else if (remaining < ramp) {
    traveled = duration - ramp - remaining ** 2 / (2 * ramp);
  }
  return (traveled * duration) / (duration - ramp);
};

export const planPlayback = (route: Route): Playback => {
  const baseMs = baseDuration(route);
  const distanceWeight = route.totalDistance > 0 ? 1 - TIME_WEIGHT : 0;
  const plans = route.segments.map((segment) => {
    const elapsed = segment.clocks.map(
      (clock, index) =>
        baseMs *
        ((1 - distanceWeight) * (clock / Math.max(1, route.totalClock)) +
          distanceWeight * ((segment.distances[index] ?? 0) / Math.max(1, route.totalDistance))),
    );
    const start = elapsed[0] ?? 0;
    const offsets = elapsed.map((ms) => ms - start);
    return {
      isFlying: isFlight(segment),
      isLong: isLongFlight(segment),
      ms: offsets.at(-1) ?? 0,
      offsets,
    };
  });

  let longMs = 0;
  let savedMs = 0;
  let shortFlightMs = 0;
  let groundMs = 0;
  for (const { isFlying, isLong, ms } of plans) {
    if (isLong) {
      longMs += Math.min(ms, LONG_FLIGHT_MS);
      savedMs += Math.max(0, ms - LONG_FLIGHT_MS);
    } else if (isFlying) {
      shortFlightMs += ms;
    } else {
      groundMs += ms;
    }
  }
  const otherMs = shortFlightMs + groundMs;
  const otherScale =
    otherMs > 0 ? Math.max(1, (baseMs * MIN_DURATION_RATIO - longMs) / otherMs) : 1;
  const fullMs =
    (BASE_PLAYBACK_MS * recordedDays(route)) / BASE_SPAN_DAYS -
    Math.min(savedMs, BASE_PLAYBACK_MS * MIN_DURATION_RATIO);
  const groundScale =
    groundMs > 0
      ? Math.max(otherScale, (fullMs - longMs - shortFlightMs * otherScale) / groundMs)
      : 1;

  const clocks = route.segments.flatMap((segment) => segment.clocks);
  const times: number[] = [];
  const starts: number[] = [];
  const flights: { start: number; end: number }[] = [];
  let durationMs = 0;
  for (const { isFlying, isLong, ms, offsets } of plans) {
    const flightScale = isLong ? Math.min(1, LONG_FLIGHT_MS / ms) : otherScale;
    const scale = isFlying ? flightScale : groundScale;
    for (const offset of offsets) {
      times.push(durationMs + offset * scale);
    }
    const start = durationMs;
    starts.push(start);
    durationMs += ms * scale;
    if (isFlying && ms > 0) {
      flights.push({ end: durationMs, start });
    }
  }

  const pace: Pace = (progress) => {
    const elapsed = Math.min(1, Math.max(0, progress)) * durationMs;
    const flight = flights.find(({ start, end }) => start < elapsed && elapsed < end);
    const target = flight
      ? flight.start + easeFlight(elapsed - flight.start, flight.end - flight.start)
      : elapsed;
    const index = firstIndexAtOrAbove(times, target);
    const toTime = times[index];
    const fromTime = times[index - 1];
    if (toTime === undefined) {
      return route.totalClock;
    }
    if (fromTime === undefined || toTime <= fromTime) {
      return clocks[index] ?? 0;
    }
    return lerp(
      clocks[index - 1] ?? 0,
      clocks[index] ?? 0,
      (target - fromTime) / (toTime - fromTime),
    );
  };
  return {
    durationMs,
    pace,
    segmentStarts: starts.map((start) => start / Math.max(1, durationMs)),
  };
};
