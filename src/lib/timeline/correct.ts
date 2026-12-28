import { haversineMeters } from "#/lib/geo";
import { activityTrack, buildTrack, firstIndexAtOrAbove } from "#/lib/timeline/route";

import type { AreaLocator } from "#/lib/area/locate";
import type { LatLng } from "#/lib/geo";
import type { Track } from "#/lib/timeline/route";
import type { Activity, TimelineEntry, TrackPath, Visit } from "#/lib/timeline/types";

type SpeedRule = { base: number; cap: number; sustained?: number; averageFactor?: number };

type Fix = { point: LatLng; time: number };

type Context = { limit: number; isHumanPowered: boolean; check: (fix: Fix) => boolean };

const KMH = 1000 / 3_600_000;
const SLACK_METERS = 1000;
const STAY_RADIUS_METERS = 2000;
const ADJACENT_GAP_MS = 30 * 60_000;
const MIN_DURATION_MS = 60_000;
const DETOUR_RATIO = 2.5;
const RAIL_DETOUR_MARGIN_METERS = 3000;
const ROAD_DETOUR_MARGIN_METERS = 10_000;
const OVERSHOOT_RATIO = 0.1;
const SPIKE_RATIO = 2;
const HUMAN_SPIKE_RATIO = 3;
const SPIKE_MIN_METERS = 1500;
const RUN_METERS = 300;
const MAX_RUN_MS = 10 * 60_000;
const AVERAGE_SPEED_FACTOR = 2;
const STAY_LIMIT = 20 * KMH;
const OPEN_LIMIT = 330 * KMH;
const MAX_SPIKE_PASSES = 5;

const SPEED_RULES: Record<string, SpeedRule> = {
  CYCLING: { base: 45, cap: 60, sustained: 30 },
  FLYING: { base: 1100, cap: 1100 },
  IN_BUS: { base: 90, cap: 120 },
  IN_FERRY: { averageFactor: 1.3, base: 60, cap: 90 },
  IN_PASSENGER_VEHICLE: { base: 130, cap: 200 },
  IN_SUBWAY: { base: 100, cap: 120 },
  IN_TRAIN: { base: 130, cap: 330 },
  IN_TRAM: { base: 80, cap: 80 },
  IN_VEHICLE: { base: 130, cap: 330 },
  MOTORCYCLING: { base: 130, cap: 200 },
  RUNNING: { base: 30, cap: 30, sustained: 20 },
  SAILING: { averageFactor: 1.3, base: 60, cap: 90 },
  STILL: { base: 20, cap: 20, sustained: 8 },
  WALKING: { base: 20, cap: 20, sustained: 8 },
};

const DEFAULT_RULE: SpeedRule = { base: 130, cap: 330 };

const RAIL_TYPES = new Set(["IN_SUBWAY", "IN_TRAIN", "IN_TRAM"]);

const VEHICLE_TYPE = "IN_VEHICLE";

const ROAD_TYPES = new Set([
  "IN_BUS",
  "IN_PASSENGER_VEHICLE",
  "IN_TAXI",
  VEHICLE_TYPE,
  "MOTORCYCLING",
]);

const FERRY_TYPE = "IN_FERRY";
const SEA_STEP_METERS = 1000;
const MIN_SEA_RUN_METERS = 20_000;

const ruleOf = (activityType: string) => SPEED_RULES[activityType] ?? DEFAULT_RULE;

const isHumanPowered = (activityType: string) => ruleOf(activityType).sustained !== undefined;

const durationOf = (start: number, end: number) => Math.max(MIN_DURATION_MS, end - start);

const speedLimit = (activity: Activity) => {
  const rule = ruleOf(activity.activityType);
  const average =
    haversineMeters(activity.from, activity.to) / durationOf(activity.start, activity.end);
  return Math.min(
    rule.cap * KMH,
    Math.max(rule.base * KMH, average * (rule.averageFactor ?? AVERAGE_SPEED_FACTOR)),
  );
};

const reachable = (from: Fix, to: Fix, limit: number) =>
  haversineMeters(from.point, to.point) <= SLACK_METERS + limit * Math.abs(to.time - from.time);

const anchorEndpoint = (point: LatLng, anchor: Visit | undefined, gapMs: number, limit: number) =>
  anchor &&
  gapMs <= ADJACENT_GAP_MS &&
  haversineMeters(point, anchor.location) > SLACK_METERS + limit * Math.max(0, gapMs)
    ? anchor.location
    : point;

type Neighbors = { before: Visit | undefined; after: Visit | undefined };

const adjacentVisits = (visits: Visit[], activities: Activity[]) => {
  const timeline = [...visits, ...activities].toSorted((a, b) => a.start - b.start);
  const neighbors = new Map<Activity, Neighbors>();
  for (const [index, entry] of timeline.entries()) {
    if (entry.kind === "activity") {
      const before = timeline[index - 1];
      const after = timeline[index + 1];
      neighbors.set(entry, {
        after: after?.kind === "visit" ? after : undefined,
        before: before?.kind === "visit" ? before : undefined,
      });
    }
  }
  return neighbors;
};

const correctEndpoints = (activity: Activity, { before, after }: Neighbors): Activity => {
  const limit = speedLimit(activity);
  const from = anchorEndpoint(
    activity.from,
    before,
    before ? activity.start - before.end : Infinity,
    limit,
  );
  const to = anchorEndpoint(
    activity.to,
    after,
    after ? after.start - activity.end : Infinity,
    limit,
  );
  return from === activity.from && to === activity.to ? activity : { ...activity, from, to };
};

const nearestFix = ({ points, times }: Track, time: number): Fix | undefined => {
  const index = firstIndexAtOrAbove(times, time);
  const previous = times[index - 1] ?? -Infinity;
  const nearest = time - previous < (times[index] ?? Infinity) - time ? index - 1 : index;
  const point = points[nearest];
  const fixTime = times[nearest];
  return point && fixTime !== undefined && Math.abs(fixTime - time) <= ADJACENT_GAP_MS
    ? { point, time: fixTime }
    : undefined;
};

const joinEndpoint = (endpoint: Fix, neighbor: Fix | undefined, track: Track, limit: number) => {
  if (!neighbor || Math.abs(neighbor.time - endpoint.time) > ADJACENT_GAP_MS) {
    return endpoint.point;
  }
  const witness = nearestFix(track, endpoint.time);
  return witness &&
    !reachable(endpoint, neighbor, limit) &&
    !reachable(endpoint, witness, limit) &&
    reachable(neighbor, witness, limit)
    ? neighbor.point
    : endpoint.point;
};

const joinActivities = (activities: Activity[], track: Track) =>
  activities.map((activity, index): Activity => {
    const limit = speedLimit(activity);
    const before = activities[index - 1];
    const after = activities[index + 1];
    const from = joinEndpoint(
      { point: activity.from, time: activity.start },
      before && { point: before.to, time: before.end },
      track,
      limit,
    );
    const to = joinEndpoint(
      { point: activity.to, time: activity.end },
      after && { point: after.from, time: after.start },
      track,
      limit,
    );
    return from === activity.from && to === activity.to ? activity : { ...activity, from, to };
  });

const witnessBeside = (track: Track, junction: Fix, fallback: Fix, step: -1 | 1) => {
  const first = firstIndexAtOrAbove(track.times, junction.time);
  for (let index = step === 1 ? first : first - 1; ; index += step) {
    const point = track.points[index];
    const time = track.times[index];
    if (!point || time === undefined || (time - fallback.time) * step > 0) {
      return fallback;
    }
    if (haversineMeters(point, junction.point) > RUN_METERS) {
      return { point, time };
    }
  }
};

const junctionReplacement = (before: Activity, after: Activity, track: Track) => {
  if (
    after.start - before.end > ADJACENT_GAP_MS ||
    haversineMeters(before.to, after.from) > RUN_METERS
  ) {
    return;
  }
  const junction = { point: before.to, time: before.end };
  const previous = witnessBeside(track, junction, { point: before.from, time: before.start }, -1);
  const following = witnessBeside(track, junction, { point: after.to, time: after.end }, 1);
  const limit = Math.max(speedLimit(before), speedLimit(after));
  if (
    reachable(previous, junction, limit) ||
    reachable(junction, following, limit) ||
    !reachable(previous, following, limit)
  ) {
    return;
  }
  return junction.time - previous.time < following.time - junction.time
    ? previous.point
    : following.point;
};

const correctJunctions = (activities: Activity[], track: Track) => {
  const corrected = [...activities];
  for (let index = 1; index < corrected.length; index += 1) {
    const before = corrected[index - 1]!;
    const after = corrected[index]!;
    const point = junctionReplacement(before, after, track);
    if (point) {
      corrected[index - 1] = { ...before, to: point };
      corrected[index] = { ...after, from: point };
    }
  }
  return corrected;
};

const relabelImpossibleWalk = (activity: Activity): Activity => {
  const rule = ruleOf(activity.activityType);
  if (rule.sustained === undefined) {
    return activity;
  }
  const direct = haversineMeters(activity.from, activity.to);
  return direct > SLACK_METERS + rule.cap * KMH * durationOf(activity.start, activity.end)
    ? { ...activity, activityType: VEHICLE_TYPE }
    : activity;
};

const trackLength = (points: LatLng[]) =>
  points.slice(1).reduce((sum, point, index) => sum + haversineMeters(points[index]!, point), 0);

const hasSeaCrossing = (points: LatLng[], locate: AreaLocator) => {
  let run = 0;
  let hasFixAtSea = false;
  let previous = points[0]!;
  for (const point of points.slice(1)) {
    const length = haversineMeters(previous, point);
    const steps = Math.max(1, Math.ceil(length / SEA_STEP_METERS));
    for (let step = 1; step <= steps; step += 1) {
      const ratio = step / steps;
      const sample =
        step === steps
          ? point
          : {
              lat: previous.lat + (point.lat - previous.lat) * ratio,
              lng: previous.lng + (point.lng - previous.lng) * ratio,
            };
      if (locate(sample)) {
        run = 0;
        hasFixAtSea = false;
      } else {
        run += length / steps;
        hasFixAtSea ||= step === steps;
        if (hasFixAtSea && run >= MIN_SEA_RUN_METERS) {
          return true;
        }
      }
    }
    previous = point;
  }
  return false;
};

const relabelSeaCrossing = (
  activity: Activity,
  track: Track,
  locate: AreaLocator | undefined,
): Activity => {
  if (!locate || !ROAD_TYPES.has(activity.activityType)) {
    return activity;
  }
  const { points } = activityTrack(activity, track);
  if (
    trackLength(points) < MIN_SEA_RUN_METERS ||
    !locate(activity.from) ||
    !locate(activity.to) ||
    !hasSeaCrossing(points, locate)
  ) {
    return activity;
  }
  return { ...activity, activityType: FERRY_TYPE };
};

const activityContext = (activity: Activity): Context => {
  const limit = speedLimit(activity);
  const start = { point: activity.from, time: activity.start };
  const end = { point: activity.to, time: activity.end };
  const direct = haversineMeters(activity.from, activity.to);
  const humanPowered = isHumanPowered(activity.activityType);
  const margin = RAIL_TYPES.has(activity.activityType)
    ? RAIL_DETOUR_MARGIN_METERS
    : ROAD_DETOUR_MARGIN_METERS;
  const detourLimit = Math.max(direct * DETOUR_RATIO, direct + margin);
  const farthest = direct + Math.max(margin, direct * OVERSHOOT_RATIO);
  const isOnTheWay = (point: LatLng) => {
    const fromStart = haversineMeters(activity.from, point);
    const toEnd = haversineMeters(point, activity.to);
    return fromStart + toEnd <= detourLimit && Math.max(fromStart, toEnd) <= farthest;
  };
  return {
    check: (fix) =>
      reachable(start, fix, limit) &&
      reachable(fix, end, limit) &&
      (humanPowered || isOnTheWay(fix.point)),
    isHumanPowered: humanPowered,
    limit,
  };
};

const visitContext = (visit: Visit): Context => ({
  check: (fix) => haversineMeters(visit.location, fix.point) <= STAY_RADIUS_METERS,
  isHumanPowered: true,
  limit: STAY_LIMIT,
});

const OPEN_CONTEXT: Context = { check: () => true, isHumanPowered: false, limit: OPEN_LIMIT };

const isOutAndBack = (previous: Fix, run: Fix[], following: Fix, context: Context) => {
  const first = run[0]!;
  const last = run.at(-1)!;
  const out = haversineMeters(previous.point, first.point);
  const back = haversineMeters(last.point, following.point);
  const direct = haversineMeters(previous.point, following.point);
  const ratio = context.isHumanPowered ? HUMAN_SPIKE_RATIO : SPIKE_RATIO;
  if (Math.min(out, back) <= SPIKE_MIN_METERS || out + back <= ratio * direct + SPIKE_MIN_METERS) {
    return false;
  }
  if (context.isHumanPowered) {
    return out + back > context.limit * Math.max(MIN_DURATION_MS, following.time - previous.time);
  }
  return last.time - first.time <= MAX_RUN_MS;
};

const runEnd = (fixes: Fix[], kept: number[], position: number) => {
  const first = fixes[kept[position]!]!;
  let end = position + 1;
  while (
    end < kept.length &&
    haversineMeters(first.point, fixes[kept[end]!]!.point) <= RUN_METERS
  ) {
    end += 1;
  }
  return end;
};

const isSpikeRun = (
  previous: number,
  run: number[],
  following: number,
  fixes: Fix[],
  contexts: Context[],
) => {
  const context = contexts[run[0]!]!;
  const runFixes = run.map((index) => fixes[index]!);
  const unreachableBefore = !reachable(
    fixes[previous]!,
    runFixes[0]!,
    Math.max(context.limit, contexts[previous]!.limit),
  );
  const unreachableAfter = !reachable(
    runFixes.at(-1)!,
    fixes[following]!,
    Math.max(context.limit, contexts[following]!.limit),
  );
  return (
    (unreachableBefore && unreachableAfter) ||
    isOutAndBack(fixes[previous]!, runFixes, fixes[following]!, context)
  );
};

const isDetachedRun = (
  before: number[],
  run: number[],
  after: number[],
  fixes: Fix[],
  contexts: Context[],
) => {
  const [previous, beforePrevious] = before;
  const [following, afterFollowing] = after;
  const first = run[0]!;
  const last = run.at(-1)!;
  if (previous === undefined || following === undefined || contexts[first]!.isHumanPowered) {
    return false;
  }
  const connects = (from: number, to: number) =>
    reachable(fixes[from]!, fixes[to]!, Math.max(contexts[from]!.limit, contexts[to]!.limit));
  if (!connects(previous, following)) {
    return false;
  }
  return (
    (afterFollowing !== undefined &&
      !connects(last, following) &&
      !connects(last, afterFollowing) &&
      connects(following, afterFollowing)) ||
    (beforePrevious !== undefined &&
      !connects(previous, first) &&
      !connects(beforePrevious, first) &&
      connects(beforePrevious, previous))
  );
};

const removeSpikes = (fixes: Fix[], contexts: Context[]) => {
  let kept = fixes.map((_, index) => index);
  for (let pass = 0; pass < MAX_SPIKE_PASSES; pass += 1) {
    const next: number[] = [];
    let position = 0;
    while (position < kept.length) {
      const end = runEnd(fixes, kept, position);
      const run = kept.slice(position, end);
      const previous = next.at(-1);
      const following = kept[end];
      if (
        previous === undefined ||
        following === undefined ||
        !(
          isSpikeRun(previous, run, following, fixes, contexts) ||
          isDetachedRun(next.slice(-2).toReversed(), run, kept.slice(end, end + 2), fixes, contexts)
        )
      ) {
        next.push(...run);
      }
      position = end;
    }
    if (next.length === kept.length) {
      break;
    }
    kept = next;
  }
  return new Set(kept);
};

const filterFixes = (fixes: Fix[], contextAt: (time: number) => Context) => {
  const candidates: Fix[] = [];
  const contexts: Context[] = [];
  for (const fix of fixes) {
    const context = contextAt(fix.time);
    if (context.check(fix)) {
      candidates.push(fix);
      contexts.push(context);
    }
  }
  const kept = removeSpikes(candidates, contexts);
  return candidates.filter((_, index) => kept.has(index));
};

const createContextLookup = (activities: Activity[], visits: Visit[]) => {
  const activityContexts = activities.map((activity) => ({
    context: activityContext(activity),
    end: activity.end,
    start: activity.start,
  }));
  const visitContexts = visits.map((visit) => ({
    context: visitContext(visit),
    end: visit.end,
    start: visit.start,
  }));
  const find = (windows: typeof activityContexts, time: number) => {
    let low = 0;
    let high = windows.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if ((windows[middle]?.start ?? 0) <= time) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    for (let index = low - 1; index >= 0 && index >= low - 3; index -= 1) {
      const window = windows[index];
      if (window && window.start <= time && time <= window.end) {
        return window.context;
      }
    }
    return;
  };
  return (time: number) =>
    find(activityContexts, time) ?? find(visitContexts, time) ?? OPEN_CONTEXT;
};

const correctActivityPath = (activity: Activity) => {
  if (activity.path.length === 0) {
    return activity;
  }
  const last = activity.path.length + 1;
  const context = activityContext(activity);
  const candidates = activity.path
    .map((point, index) => ({
      point,
      time: activity.start + ((activity.end - activity.start) * (index + 1)) / last,
    }))
    .filter((fix) => context.check(fix));
  const sequence = [
    { point: activity.from, time: activity.start },
    ...candidates,
    { point: activity.to, time: activity.end },
  ];
  const kept = removeSpikes(
    sequence,
    sequence.map(() => context),
  );
  const path = sequence.filter((_, index) => kept.has(index)).slice(1, -1);
  return path.length === activity.path.length
    ? activity
    : { ...activity, path: path.map((fix) => fix.point) };
};

export const correctEntries = (entries: TimelineEntry[], locate?: AreaLocator): TimelineEntry[] => {
  const visits = entries
    .filter((entry) => entry.kind === "visit")
    .toSorted((a, b) => a.start - b.start);
  const originals = entries
    .filter((entry) => entry.kind === "activity")
    .toSorted((a, b) => a.start - b.start);
  const neighbors = adjacentVisits(visits, originals);
  const paths = entries.filter((entry) => entry.kind === "path");
  const rawTrack = buildTrack(paths);
  const anchored = originals.map((activity) =>
    correctEndpoints(activity, neighbors.get(activity) ?? { after: undefined, before: undefined }),
  );
  const activities = joinActivities(correctJunctions(anchored, rawTrack), rawTrack).map(
    (activity) =>
      correctActivityPath(relabelSeaCrossing(relabelImpossibleWalk(activity), rawTrack, locate)),
  );
  const contextAt = createContextLookup(activities, visits);

  const kept = filterFixes(
    rawTrack.points.map((point, index) => ({ point, time: rawTrack.times[index] ?? 0 })),
    contextAt,
  );
  const keptKeys = new Set(kept.map((fix) => `${fix.time}:${fix.point.lat}:${fix.point.lng}`));
  const correctedPaths = paths.map((path): TrackPath => {
    const indexes = path.points
      .map((point, index) => ({ index, point }))
      .filter(({ index, point }) =>
        keptKeys.has(`${path.times[index] ?? path.start}:${point.lat}:${point.lng}`),
      )
      .map(({ index }) => index);
    return indexes.length === path.points.length
      ? path
      : {
          ...path,
          points: indexes.map((index) => path.points[index]!),
          times: indexes.map((index) => path.times[index] ?? path.start),
        };
  });
  const track = buildTrack(correctedPaths);

  const correctedActivities = activities.map((activity, index): Activity => {
    const original = originals[index] ?? activity;
    const corrected = trackLength(activityTrack(activity, track).points);
    const rawLength = trackLength(activityTrack(original, rawTrack).points);
    const duration = durationOf(activity.start, activity.end);
    const direct = haversineMeters(activity.from, activity.to);
    const { sustained } = ruleOf(activity.activityType);
    const limit = sustained === undefined ? speedLimit(activity) : sustained * KMH;
    const isTooFast = activity.distanceMeters > SLACK_METERS + limit * duration;
    const wasCorrected = activity !== original || corrected < rawLength;
    if (!isTooFast && !wasCorrected) {
      return activity;
    }
    const distanceMeters = Math.min(
      activity.distanceMeters,
      wasCorrected ? Math.max(corrected, direct) : Infinity,
      Math.max(direct, SLACK_METERS + limit * duration),
    );
    return distanceMeters === activity.distanceMeters ? activity : { ...activity, distanceMeters };
  });

  return [
    ...entries.filter((entry) => entry.kind === "visit"),
    ...correctedActivities,
    ...correctedPaths,
  ].toSorted((a, b) => a.start - b.start);
};
