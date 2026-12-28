import { secureRandom } from "#/lib/timeline/home-zone";

import type { LatLng } from "#/lib/geo";
import type { Route, RouteSegment } from "#/lib/timeline/route";
import type { TimelineEntry } from "#/lib/timeline/types";

export type PlaceShift = { center: LatLng; eastMeters: number; northMeters: number };

const MIN_STAY_MS = 3_600_000;
const MIN_VISITS = 5;
const SAME_PLACE_METERS = 200;
const MIN_SHIFT_METERS = 300;
const MAX_SHIFT_METERS = 600;
const REACH_METERS = 1500;
const METERS_PER_DEGREE = 111_320;

type Plane = { east: number; north: number };

const planeFrom = (origin: LatLng, { lat, lng }: LatLng): Plane => ({
  east:
    (((lng - origin.lng + 540) % 360) - 180) *
    Math.cos((origin.lat * Math.PI) / 180) *
    METERS_PER_DEGREE,
  north: (lat - origin.lat) * METERS_PER_DEGREE,
});

const metersBetween = (origin: LatLng, point: LatLng) => {
  const { east, north } = planeFrom(origin, point);
  return Math.hypot(east, north);
};

type Place = { center: LatLng; visits: number };

export const buildPlaceShifts = (
  entries: TimelineEntry[],
  random: () => number = secureRandom,
): PlaceShift[] => {
  const places: Place[] = [];
  for (const entry of entries) {
    if (entry.kind !== "visit" || entry.end - entry.start < MIN_STAY_MS) {
      continue;
    }
    const { location } = entry;
    const place = places.find(({ center }) => metersBetween(center, location) <= SAME_PLACE_METERS);
    if (place) {
      const { east, north } = planeFrom(place.center, location);
      const weight = 1 / (place.visits + 1);
      place.center = {
        lat: place.center.lat + (north * weight) / METERS_PER_DEGREE,
        lng:
          place.center.lng +
          (east * weight) / (Math.cos((place.center.lat * Math.PI) / 180) * METERS_PER_DEGREE),
      };
      place.visits += 1;
    } else {
      places.push({ center: location, visits: 1 });
    }
  }
  return places
    .filter(({ visits }) => visits >= MIN_VISITS)
    .map(({ center }) => {
      const meters = MIN_SHIFT_METERS + (MAX_SHIFT_METERS - MIN_SHIFT_METERS) * random();
      const angle = 2 * Math.PI * random();
      return {
        center,
        eastMeters: meters * Math.cos(angle),
        northMeters: meters * Math.sin(angle),
      };
    });
};

const pullAt = (meters: number) => {
  const ratio = Math.min(1, meters / REACH_METERS);
  return 1 - ratio * ratio * (3 - 2 * ratio);
};

const REACH_DEGREES = REACH_METERS / METERS_PER_DEGREE;

export const shiftPoint = (point: LatLng, shifts: PlaceShift[]): LatLng => {
  let east = 0;
  let north = 0;
  for (const shift of shifts) {
    if (Math.abs(point.lat - shift.center.lat) > REACH_DEGREES) {
      continue;
    }
    const pull = pullAt(metersBetween(shift.center, point));
    east += shift.eastMeters * pull;
    north += shift.northMeters * pull;
  }
  if (east === 0 && north === 0) {
    return point;
  }
  return {
    lat: point.lat + north / METERS_PER_DEGREE,
    lng: point.lng + east / (Math.cos((point.lat * Math.PI) / 180) * METERS_PER_DEGREE),
  };
};

const shiftSegment = (segment: RouteSegment, shifts: PlaceShift[]): RouteSegment => {
  const points = segment.points.map((point) => shiftPoint(point, shifts));
  return points.every((point, index) => point === segment.points[index])
    ? segment
    : { ...segment, points };
};

export const shiftRoute = (route: Route, shifts: PlaceShift[]): Route =>
  shifts.length === 0
    ? route
    : { ...route, segments: route.segments.map((segment) => shiftSegment(segment, shifts)) };
