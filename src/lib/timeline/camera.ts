import { haversineMeters } from "#/lib/geo";
import { positionAt } from "#/lib/timeline/route";

import type { LatLng } from "#/lib/geo";
import type { Route } from "#/lib/timeline/route";

export type Camera = { center: LatLng; zoom: number };

const EQUATOR_METERS_PER_PIXEL = 156_543.033_92;
const MIN_ZOOM = 4;
const MAX_ZOOM = 17;
const VIEW_FILL = 0.45;
const WINDOW_PLAYBACK_MS = 800;
const WINDOW_SAMPLES = 8;
const SMOOTHING_MS = 900;

const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

export const zoomForSpan = (meters: number, lat: number, viewportPx: number) => {
  if (meters <= 0) {
    return MAX_ZOOM;
  }
  const metersPerPixel = meters / (viewportPx * VIEW_FILL);
  return clampZoom(
    Math.log2((EQUATOR_METERS_PER_PIXEL * Math.cos((lat * Math.PI) / 180)) / metersPerPixel),
  );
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
  const window = (route.totalClock * WINDOW_PLAYBACK_MS) / Math.max(1, playbackMs);
  let span = 0;
  for (let index = 0; index <= WINDOW_SAMPLES; index += 1) {
    const sampleClock = clock - window + (2 * window * index) / WINDOW_SAMPLES;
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
  const ratio = 1 - Math.exp(-Math.max(0, deltaMs) / SMOOTHING_MS);
  return { center: target.center, zoom: current.zoom + (target.zoom - current.zoom) * ratio };
};
