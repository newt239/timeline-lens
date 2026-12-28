import { greatCircleBetween, haversineMeters } from "#/lib/geo";

import type { LatLng } from "#/lib/geo";
import type { Activity, TimelineEntry } from "#/lib/timeline/types";

export type Track = { points: LatLng[]; times: number[] };

export type RouteSegment = Track & {
  activityType: string;
  distances: number[];
  clocks: number[];
  hiddenZone?: number;
};

const NO_POINTS: LatLng[] = [];

export const drawnPoints = (segment: RouteSegment) =>
  segment.hiddenZone === undefined ? segment.points : NO_POINTS;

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

export const firstIndexAtOrAbove = (values: number[], target: number) => {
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

export const alongGreatCircles = (track: Track): Track => {
  const points: LatLng[] = [];
  const times: number[] = [];
  for (const [index, point] of track.points.entries()) {
    const previous = track.points[index - 1];
    const time = track.times[index] ?? 0;
    if (previous) {
      const previousTime = track.times[index - 1] ?? time;
      const between = greatCircleBetween(previous, point);
      for (const [step, middle] of between.entries()) {
        points.push(middle);
        times.push(previousTime + ((time - previousTime) * (step + 1)) / (between.length + 1));
      }
    }
    points.push(point);
    times.push(time);
  }
  return points.length === track.points.length ? track : { points, times };
};

const GAP_ACTIVITY_TYPE = "GAP";

type GapRule = { maxMs: number; maxSpeed: number };

const HOUR_MS = 3_600_000;
const MIN_GAP_METERS = 300;

const ON_FOOT_GAP: GapRule = { maxMs: 6 * HOUR_MS, maxSpeed: 3 };
const RAIL_GAP: GapRule = { maxMs: 12 * HOUR_MS, maxSpeed: 100 };
const ROAD_GAP: GapRule = { maxMs: 12 * HOUR_MS, maxSpeed: 45 };

const GAP_RULES: Record<string, GapRule> = {
  CYCLING: { maxMs: 6 * HOUR_MS, maxSpeed: 12 },
  FLYING: { maxMs: 48 * HOUR_MS, maxSpeed: 320 },
  IN_BUS: RAIL_GAP,
  IN_SUBWAY: RAIL_GAP,
  IN_TRAIN: RAIL_GAP,
  IN_TRAM: RAIL_GAP,
  RUNNING: ON_FOOT_GAP,
  STILL: ON_FOOT_GAP,
  WALKING: ON_FOOT_GAP,
};

const gapRuleOf = (activityType: string) => GAP_RULES[activityType] ?? ROAD_GAP;

const gapBetween = (previous: Activity, next: Activity): Track | undefined => {
  const idleMs = next.start - previous.end;
  const meters = haversineMeters(previous.to, next.from);
  const rules = [gapRuleOf(previous.activityType), gapRuleOf(next.activityType)];
  const rule = rules[0]!.maxSpeed >= rules[1]!.maxSpeed ? rules[0]! : rules[1]!;
  if (
    idleMs < 0 ||
    meters < MIN_GAP_METERS ||
    idleMs > rule.maxMs ||
    meters > (rule.maxSpeed * idleMs) / 1000
  ) {
    return undefined;
  }
  return alongGreatCircles({ points: [previous.to, next.from], times: [previous.end, next.start] });
};

const sortedActivities = (entries: TimelineEntry[]) =>
  entries.filter((entry) => entry.kind === "activity").toSorted((a, b) => a.start - b.start);

export const buildGaps = (entries: TimelineEntry[]): Track[] =>
  sortedActivities(entries).flatMap((activity, index, activities) => {
    const previous = activities[index - 1];
    const gap = previous && gapBetween(previous, activity);
    return gap ? [gap] : [];
  });

export const buildRoute = (entries: TimelineEntry[]): Route => {
  const track = buildTrack(entries);
  const activities = sortedActivities(entries);
  const sources =
    activities.length > 0
      ? activities.flatMap((activity, index) => {
          const previous = activities[index - 1];
          const gap = previous && gapBetween(previous, activity);
          const source = {
            activityType: activity.activityType,
            track: alongGreatCircles(activityTrack(activity, track)),
          };
          return gap ? [{ activityType: GAP_ACTIVITY_TYPE, track: gap }, source] : [source];
        })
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

export type Pace = (progress: number) => number;

export type Playback = { durationMs: number; pace: Pace; segmentStarts: number[] };

const PLAYBACK_MS_PER_METER = 11 / 1000;
const PLAYBACK_MS_PER_CLOCK_MS = 60 / 3_600_000;
const MAX_GAP_CLOCK_MS = 10 * 60_000;
const MIN_PLAYBACK_MS = 3000;
const LONG_FLIGHT_METERS = 2_000_000;
const MAX_FLIGHT_MS = 3000;
const MIN_FLIGHT_MS = 2500;
const FLIGHT_RAMP_MS = 1000;
const MIN_FLIGHT_PACE = 0.5;

export const isFlight = (segment: RouteSegment) => segment.activityType === "FLYING";

export const isLongFlight = (segment: RouteSegment) =>
  isFlight(segment) &&
  (segment.distances.at(-1) ?? 0) - (segment.distances[0] ?? 0) >= LONG_FLIGHT_METERS;

const flightPace = ({ distances }: RouteSegment) => {
  const meters = (distances.at(-1) ?? 0) - (distances[0] ?? 0);
  return Math.min(1, Math.max(MIN_FLIGHT_PACE, Math.sqrt(meters / LONG_FLIGHT_METERS)));
};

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

const elapsedTimes = ({ clocks, distances }: RouteSegment) => {
  let elapsed = 0;
  return clocks.map((clock, index) => {
    const gap = Math.min(MAX_GAP_CLOCK_MS, clock - (clocks[index - 1] ?? clock));
    const distance = distances[index] ?? 0;
    const meters = distance - (distances[index - 1] ?? distance);
    elapsed += gap * PLAYBACK_MS_PER_CLOCK_MS + meters * PLAYBACK_MS_PER_METER;
    return elapsed;
  });
};

export const planPlayback = (route: Route, speed = 1): Playback => {
  const clocks = route.segments.flatMap((segment) => segment.clocks);
  const times: number[] = [];
  const starts: number[] = [];
  const flights: { start: number; end: number }[] = [];
  let durationMs = 0;
  const plans = route.segments.map((segment) => {
    const elapsed = elapsedTimes(segment);
    const ms = elapsed.at(-1) ?? 0;
    const scale = isFlight(segment)
      ? Math.min(1, (MAX_FLIGHT_MS * flightPace(segment)) / Math.max(1, ms))
      : 1;
    return { elapsed, ms, scale, segment };
  });
  const plannedMs = plans.reduce((sum, { ms, scale }) => sum + ms * scale, 0);
  const stretch = Math.max(1, MIN_PLAYBACK_MS / Math.max(1, plannedMs));
  for (const { elapsed, ms, scale: baseScale, segment } of plans) {
    const unhurried = baseScale * stretch;
    const floor = isFlight(segment)
      ? Math.min(unhurried, (MIN_FLIGHT_MS * flightPace(segment)) / Math.max(1, ms))
      : 0;
    const scale = Math.max(unhurried / speed, floor);
    const start = durationMs;
    for (const at of elapsed) {
      times.push(start + at * scale);
    }
    starts.push(start);
    durationMs += ms * scale;
    if (isFlight(segment) && ms > 0) {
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

const PROGRESS_SEARCH_STEPS = 40;

export const progressAt = (pace: Pace, clock: number) => {
  let low = 0;
  let high = 1;
  for (let step = 0; step < PROGRESS_SEARCH_STEPS; step += 1) {
    const middle = (low + high) / 2;
    if (pace(middle) < clock) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return high;
};
