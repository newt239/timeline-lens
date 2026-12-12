import { haversineMeters } from "#/lib/geo";
import { positionAt } from "#/lib/timeline/route";

import type { LatLng } from "#/lib/geo";
import type { Route } from "#/lib/timeline/route";

export type Camera = { center: LatLng; zoom: number };

export type CameraPath = (clock: number) => Camera | undefined;

const SAMPLES_PER_SECOND = 60;
const LOOK_AROUND_SECONDS = 0.8;
const ZOOM_IN_LEVELS = 2;
const MIN_ZOOM = 3;
const MAX_ZOOM = 17;
const EQUATOR_METERS_PER_PIXEL = 156_543.033_92;

const median = (values: Float64Array) => {
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.floor(sorted.length / 2)] ?? MAX_ZOOM;
};

const fitZoom = (route: Route, clock: number, windowClock: number, viewportPx: number) => {
  const position = positionAt(route, clock);
  if (!position) {
    return MAX_ZOOM;
  }
  let span = 0;
  for (let index = 0; index <= 8; index += 1) {
    const sampleClock = clock - windowClock + (windowClock * index) / 4;
    const sample = positionAt(route, Math.min(route.totalClock, Math.max(0, sampleClock)));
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

export const planCameraPath = (
  route: Route,
  playbackMs: number,
  viewportPx: number,
): CameraPath => {
  if (route.segments.length === 0) {
    return () => {};
  }
  const count = Math.max(2, Math.round((playbackMs / 1000) * SAMPLES_PER_SECOND) + 1);
  const clockPerSecond = (route.totalClock * 1000) / Math.max(1, playbackMs);
  const zooms = new Float64Array(count);
  for (let index = 0; index < count; index += 1) {
    const clock = (route.totalClock * index) / (count - 1);
    zooms[index] = fitZoom(route, clock, clockPerSecond * LOOK_AROUND_SECONDS, viewportPx);
  }
  const zoom = Math.min(MAX_ZOOM, Math.floor(median(zooms)) + ZOOM_IN_LEVELS);

  return (clock) => {
    const position = positionAt(route, Math.min(route.totalClock, Math.max(0, clock)));
    return position && { center: position.point, zoom };
  };
};
