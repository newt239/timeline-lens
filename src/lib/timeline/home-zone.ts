import { haversineMeters } from "#/lib/geo";
import { activityTrack, buildTrack } from "#/lib/timeline/route";

import type { LatLng } from "#/lib/geo";
import type { Track } from "#/lib/timeline/route";
import type { Activity, TimelineEntry, TrackPath } from "#/lib/timeline/types";

export type HomeZone = { center: LatLng; radiusMeters: number };

const ZONE_RADIUS_METERS = 30_000;
const MAX_CENTER_OFFSET_RATIO = 0.5;
const METERS_PER_DEGREE = 111_320;

type PlanePoint = { x: number; y: number };

const projector = ({ center }: HomeZone) => {
  const lngScale = Math.cos((center.lat * Math.PI) / 180) * METERS_PER_DEGREE;
  return ({ lat, lng }: LatLng): PlanePoint => ({
    x: (((lng - center.lng + 540) % 360) - 180) * lngScale,
    y: (lat - center.lat) * METERS_PER_DEGREE,
  });
};

const isInZone = (point: LatLng, zone: HomeZone) => {
  const { x, y } = projector(zone)(point);
  return Math.hypot(x, y) <= zone.radiusMeters;
};

export const isInHomeZones = (point: LatLng, zones: HomeZone[]) =>
  zones.some((zone) => isInZone(point, zone));

const secureRandom = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 2 ** 32;

export const buildHomeZones = (
  entries: TimelineEntry[],
  random: () => number = secureRandom,
): HomeZone[] => {
  const zones: HomeZone[] = [];
  const coveredMeters = ZONE_RADIUS_METERS * MAX_CENTER_OFFSET_RATIO;
  for (const entry of entries) {
    if (entry.kind !== "visit" || entry.semanticType !== "HOME") {
      continue;
    }
    const home = entry.location;
    if (zones.some(({ center }) => isInZone(home, { center, radiusMeters: coveredMeters }))) {
      continue;
    }
    const offsetMeters = coveredMeters * Math.sqrt(random());
    const angle = 2 * Math.PI * random();
    const lngScale = Math.cos((home.lat * Math.PI) / 180) * METERS_PER_DEGREE;
    zones.push({
      center: {
        lat: home.lat + (offsetMeters * Math.sin(angle)) / METERS_PER_DEGREE,
        lng: home.lng + (offsetMeters * Math.cos(angle)) / lngScale,
      },
      radiusMeters: ZONE_RADIUS_METERS,
    });
  }
  return zones;
};

const hiddenSpan = (from: PlanePoint, to: PlanePoint, radius: number) => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const a = dx * dx + dy * dy;
  const b = 2 * (from.x * dx + from.y * dy);
  const c = from.x * from.x + from.y * from.y - radius * radius;
  const discriminant = b * b - 4 * a * c;
  if (a === 0 || discriminant <= 0) {
    return;
  }
  const root = Math.sqrt(discriminant);
  const start = Math.max(0, (-b - root) / (2 * a));
  const end = Math.min(1, (-b + root) / (2 * a));
  return start < end ? { end, start } : undefined;
};

const lerp = (from: number, to: number, ratio: number) => from + (to - from) * ratio;

const clipOutside = (track: Track, zone: HomeZone): Track[] => {
  const project = projector(zone);
  const runs: Track[] = [];
  let run: Track = { points: [], times: [] };
  let cutCount = 0;
  const add = (point: LatLng, time: number) => {
    run.points.push(point);
    run.times.push(time);
  };
  const cut = () => {
    cutCount += 1;
    if (run.points.length > 0) {
      runs.push(run);
    }
    run = { points: [], times: [] };
  };
  let previous: { point: LatLng; time: number; plane: PlanePoint } | undefined;
  for (const [index, point] of track.points.entries()) {
    const time = track.times[index] ?? 0;
    const plane = project(point);
    const isOutside = Math.hypot(plane.x, plane.y) > zone.radiusMeters;
    const span = previous && hiddenSpan(previous.plane, plane, zone.radiusMeters);
    if (previous && span) {
      const from = previous;
      const at = (ratio: number) => {
        add(
          {
            lat: lerp(from.point.lat, point.lat, ratio),
            lng: lerp(from.point.lng, point.lng, ratio),
          },
          lerp(from.time, time, ratio),
        );
      };
      if (span.start > 0) {
        at(span.start);
      }
      cut();
      if (span.end < 1) {
        at(span.end);
        add(point, time);
      }
    } else if (isOutside) {
      add(point, time);
    } else {
      cut();
    }
    previous = { plane, point, time };
  }
  if (cutCount === 0) {
    return [track];
  }
  if (run.points.length > 0) {
    runs.push(run);
  }
  return runs;
};

const visibleRuns = (track: Track, zones: HomeZone[]) =>
  zones.reduce((runs, zone) => runs.flatMap((run) => clipOutside(run, zone)), [track]);

const lengthOf = (points: LatLng[]) => {
  let length = 0;
  for (let index = 1; index < points.length; index += 1) {
    length += haversineMeters(points[index - 1]!, points[index]!);
  }
  return length;
};

const clipActivity = (activity: Activity, track: Track, zones: HomeZone[]): Activity[] => {
  const full = activityTrack(activity, track);
  const runs = visibleRuns(full, zones);
  if (runs.length === 1 && runs[0] === full) {
    return [activity];
  }
  const fullLength = lengthOf(full.points);
  return runs.flatMap((run): Activity[] => {
    const from = run.points[0];
    const to = run.points.at(-1);
    if (!from || !to || run.points.length < 2) {
      return [];
    }
    return [
      {
        ...activity,
        distanceMeters:
          fullLength > 0 ? (activity.distanceMeters * lengthOf(run.points)) / fullLength : 0,
        end: run.times.at(-1) ?? activity.end,
        from,
        path: activity.path.length > 0 ? run.points.slice(1, -1) : [],
        start: run.times[0] ?? activity.start,
        to,
      },
    ];
  });
};

const clipPath = (path: TrackPath, zones: HomeZone[]): TrackPath[] => {
  const runs = visibleRuns(path, zones);
  if (runs.length === 1 && runs[0] === path) {
    return [path];
  }
  return runs.flatMap((run): TrackPath[] =>
    run.points.length < 2
      ? []
      : [
          {
            ...run,
            end: run.times.at(-1) ?? path.end,
            kind: "path",
            start: run.times[0] ?? path.start,
          },
        ],
  );
};

export const hideHomeZones = (entries: TimelineEntry[], zones: HomeZone[]): TimelineEntry[] => {
  if (zones.length === 0) {
    return entries;
  }
  const track = buildTrack(entries);
  return entries.flatMap((entry): TimelineEntry[] => {
    if (entry.kind === "visit") {
      return isInHomeZones(entry.location, zones) ? [] : [entry];
    }
    return entry.kind === "activity" ? clipActivity(entry, track, zones) : clipPath(entry, zones);
  });
};
