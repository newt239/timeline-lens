import { haversineMeters, toWorld } from "#/lib/geo";
import { isFlight, positionAt } from "#/lib/timeline/route";

import type { LatLng } from "#/lib/geo";
import type { Pace, Route } from "#/lib/timeline/route";

export type Camera = { center: LatLng; zoom: number };

export type CameraPath = (clock: number) => Camera | undefined;

const SAMPLES_PER_SECOND = 60;
const LOOK_AROUND_SECONDS = 0.8;
const ZOOM_IN_LEVELS = 2;
const MIN_ZOOM = 3;
const MAX_ZOOM = 17;
const TILE_SIZE = 256;
const FLIGHT_VIEWPORT_RATIO = 0.8;
const EQUATOR_METERS_PER_PIXEL = 156_543.033_92;

const median = (values: number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? MAX_ZOOM;
};

const fitZoom = (
  route: Route,
  pace: Pace,
  progress: number,
  windowProgress: number,
  viewportPx: number,
) => {
  const position = positionAt(route, pace(progress));
  if (!position) {
    return MAX_ZOOM;
  }
  let span = 0;
  for (let index = 0; index <= 8; index += 1) {
    const sample = positionAt(
      route,
      pace(progress - windowProgress + (windowProgress * index) / 4),
    );
    if (sample) {
      span = Math.max(span, 2 * haversineMeters(position.point, sample.point));
    }
  }
  if (span <= 0) {
    return MAX_ZOOM;
  }
  const metersPerPixel = span / (viewportPx * 0.6);
  const zoom = Math.log2(
    (EQUATOR_METERS_PER_PIXEL * Math.cos((position.point.lat * Math.PI) / 180)) / metersPerPixel,
  );
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
};

const flightZoom = (points: LatLng[], viewportPx: number) => {
  const worlds = points.map(toWorld);
  const extentOf = (values: number[]) => {
    let min = Infinity;
    let max = -Infinity;
    for (const value of values) {
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    return max - min;
  };
  const extent = Math.max(extentOf(worlds.map(({ x }) => x)), extentOf(worlds.map(({ y }) => y)));
  if (extent <= 0) {
    return MAX_ZOOM;
  }
  const zoom = Math.floor(Math.log2((viewportPx * FLIGHT_VIEWPORT_RATIO) / (extent * TILE_SIZE)));
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
};

export const planCameraPath = (
  route: Route,
  pace: Pace,
  playbackMs: number,
  viewportPx: number,
): CameraPath => {
  if (route.segments.length === 0) {
    return () => {};
  }
  const count = Math.max(2, Math.round((playbackMs / 1000) * SAMPLES_PER_SECOND) + 1);
  const windowProgress = (LOOK_AROUND_SECONDS * 1000) / Math.max(1, playbackMs);
  const flightZooms = route.segments.map((segment) =>
    isFlight(segment) ? flightZoom(segment.points, viewportPx) : undefined,
  );
  const groundZooms: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const progress = index / (count - 1);
    const segmentIndex = positionAt(route, pace(progress))?.segmentIndex ?? 0;
    if (flightZooms[segmentIndex] === undefined) {
      groundZooms.push(fitZoom(route, pace, progress, windowProgress, viewportPx));
    }
  }
  const zoom = Math.min(MAX_ZOOM, Math.floor(median(groundZooms)) + ZOOM_IN_LEVELS);

  return (clock) => {
    const position = positionAt(route, Math.min(route.totalClock, Math.max(0, clock)));
    return (
      position && {
        center: position.point,
        zoom: Math.min(zoom, flightZooms[position.segmentIndex] ?? zoom),
      }
    );
  };
};
