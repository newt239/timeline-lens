import { fromWorld, haversineMeters, toWorld } from "#/lib/geo";
import { positionAt } from "#/lib/timeline/route";

import type { LatLng } from "#/lib/geo";
import type { Route } from "#/lib/timeline/route";

export type Camera = { center: LatLng; zoom: number };

export type CameraPath = (clock: number) => Camera | undefined;

const SAMPLES_PER_SECOND = 60;
const LOOK_AROUND_SECONDS = 0.8;
const ZOOM_OUT_LEAD_SECONDS = 0.8;
const ZOOM_EASE_SECONDS = 0.6;
const CENTER_EASE_SECONDS = 0.12;
const MIN_ZOOM = 3;
const MAX_ZOOM = 17;
const EQUATOR_METERS_PER_PIXEL = 156_543.033_92;

const clampIndex = (index: number, length: number) => Math.min(length - 1, Math.max(0, index));

const slidingMin = (values: Float64Array, radius: number) => {
  const result = new Float64Array(values.length);
  for (let index = 0; index < values.length; index += 1) {
    let min = Infinity;
    for (let offset = -radius; offset <= radius; offset += 1) {
      min = Math.min(min, values[clampIndex(index + offset, values.length)] ?? Infinity);
    }
    result[index] = min;
  }
  return result;
};

const boxBlur = (values: Float64Array, radius: number) => {
  const result = new Float64Array(values.length);
  const width = radius * 2 + 1;
  let sum = 0;
  for (let offset = -radius; offset <= radius; offset += 1) {
    sum += values[clampIndex(offset, values.length)] ?? 0;
  }
  for (let index = 0; index < values.length; index += 1) {
    result[index] = sum / width;
    sum +=
      (values[clampIndex(index + radius + 1, values.length)] ?? 0) -
      (values[clampIndex(index - radius, values.length)] ?? 0);
  }
  return result;
};

const smooth = (values: Float64Array, seconds: number) => {
  const radius = Math.max(1, Math.round(seconds * SAMPLES_PER_SECOND));
  return boxBlur(boxBlur(boxBlur(values, radius), radius), radius);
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
  const xs = new Float64Array(count);
  const ys = new Float64Array(count);
  const zooms = new Float64Array(count);
  for (let index = 0; index < count; index += 1) {
    const clock = (route.totalClock * index) / (count - 1);
    const position = positionAt(route, clock);
    const world = position ? toWorld(position.point) : { x: 0, y: 0 };
    xs[index] = world.x;
    ys[index] = world.y;
    zooms[index] = fitZoom(route, clock, clockPerSecond * LOOK_AROUND_SECONDS, viewportPx);
  }
  const zoomPlan = smooth(
    slidingMin(zooms, Math.round(ZOOM_OUT_LEAD_SECONDS * SAMPLES_PER_SECOND)),
    ZOOM_EASE_SECONDS,
  );
  const xPlan = smooth(xs, CENTER_EASE_SECONDS);
  const yPlan = smooth(ys, CENTER_EASE_SECONDS);

  return (clock) => {
    const at = Math.min(1, Math.max(0, clock / Math.max(1, route.totalClock))) * (count - 1);
    const index = Math.min(count - 2, Math.floor(at));
    const ratio = at - index;
    const mix = (values: Float64Array) =>
      (values[index] ?? 0) + ((values[index + 1] ?? 0) - (values[index] ?? 0)) * ratio;
    return { center: fromWorld({ x: mix(xPlan), y: mix(yPlan) }), zoom: mix(zoomPlan) };
  };
};
