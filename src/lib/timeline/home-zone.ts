import type { LatLng } from "#/lib/geo";
import type { Route, RouteSegment } from "#/lib/timeline/route";
import type { TimelineEntry } from "#/lib/timeline/types";

export type HomeZone = { center: LatLng; radiusMeters: number };

export const HOME_ZONE_RADII = [3000, 5000, 10_000] as const;
export const DEFAULT_HOME_ZONE_RADIUS = 5000;
const MAX_CENTER_OFFSET_RATIO = 0.8;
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

export const secureRandom = () => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 2 ** 32;

export const buildHomeZones = (
  entries: TimelineEntry[],
  random: () => number = secureRandom,
): HomeZone[] => {
  const zones: HomeZone[] = [];
  for (const entry of entries) {
    if (entry.kind !== "visit" || entry.semanticType !== "HOME") {
      continue;
    }
    const home = entry.location;
    for (const radiusMeters of HOME_ZONE_RADII) {
      const coveredMeters = radiusMeters * MAX_CENTER_OFFSET_RATIO;
      const isCovered = zones.some(
        (zone) =>
          zone.radiusMeters === radiusMeters &&
          isInZone(home, { center: zone.center, radiusMeters: coveredMeters }),
      );
      if (isCovered) {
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
        radiusMeters,
      });
    }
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

type Sample = { point: LatLng; time: number; clock: number; distance: number };

type Piece = { isInside: boolean; hasEntry: boolean; hasExit: boolean; samples: Sample[] };

const samplesOf = ({ points, times, clocks, distances }: RouteSegment): Sample[] =>
  points.map((point, index) => ({
    clock: clocks[index] ?? 0,
    distance: distances[index] ?? 0,
    point,
    time: times[index] ?? 0,
  }));

const between = (from: Sample, to: Sample, ratio: number): Sample => ({
  clock: lerp(from.clock, to.clock, ratio),
  distance: lerp(from.distance, to.distance, ratio),
  point: {
    lat: lerp(from.point.lat, to.point.lat, ratio),
    lng: lerp(from.point.lng, to.point.lng, ratio),
  },
  time: lerp(from.time, to.time, ratio),
});

const splitByZone = (samples: Sample[], zone: HomeZone): Piece[] => {
  const project = projector(zone);
  const [first, ...rest] = samples;
  if (!first) {
    return [];
  }
  const pieces: Piece[] = [];
  let piece: Piece = {
    hasEntry: false,
    hasExit: false,
    isInside: isInZone(first.point, zone),
    samples: [first],
  };
  const turn = (at: Sample) => {
    piece.samples.push(at);
    piece.hasExit = piece.isInside;
    pieces.push(piece);
    piece = { hasEntry: !piece.isInside, hasExit: false, isInside: !piece.isInside, samples: [at] };
  };
  let previous = first;
  for (const sample of rest) {
    const span = hiddenSpan(project(previous.point), project(sample.point), zone.radiusMeters);
    if (span) {
      if (!piece.isInside) {
        turn(between(previous, sample, span.start));
      }
      if (span.end < 1) {
        turn(between(previous, sample, span.end));
      }
    }
    piece.samples.push(sample);
    previous = sample;
  }
  pieces.push(piece);
  return pieces.filter((item) => item.samples.length >= 2);
};

const toSegment = (activityType: string, samples: Sample[], hiddenZone?: number): RouteSegment => ({
  activityType,
  clocks: samples.map(({ clock }) => clock),
  distances: samples.map(({ distance }) => distance),
  ...(hiddenZone === undefined ? {} : { hiddenZone }),
  points: samples.map(({ point }) => point),
  times: samples.map(({ time }) => time),
});

const maskPiece = ({ hasEntry, hasExit, samples }: Piece, zone: HomeZone): Sample[] => {
  const first = samples[0]!;
  const last = samples.at(-1)!;
  const edge = hasEntry ? first.point : hasExit ? last.point : zone.center;
  return [
    { ...first, point: edge },
    { ...last, point: hasExit ? last.point : edge },
  ];
};

export const hideRouteZones = (route: Route, zones: HomeZone[]): Route => {
  if (zones.length === 0) {
    return route;
  }
  let { segments } = route;
  for (const [zoneIndex, zone] of zones.entries()) {
    segments = segments.flatMap((segment) =>
      segment.hiddenZone === undefined
        ? splitByZone(samplesOf(segment), zone).map((piece) =>
            piece.isInside
              ? toSegment(segment.activityType, maskPiece(piece, zone), zoneIndex)
              : toSegment(segment.activityType, piece.samples),
          )
        : [segment],
    );
  }
  return {
    ...route,
    segmentEnds: segments.map((segment) => segment.clocks.at(-1) ?? 0),
    segments,
  };
};
