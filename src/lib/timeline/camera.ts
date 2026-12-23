import { haversineMeters } from "#/lib/geo";
import { isFlight, isLongFlight, positionAt } from "#/lib/timeline/route";

import type { LatLng } from "#/lib/geo";
import type { Pace, Route, RouteSegment } from "#/lib/timeline/route";

export type Camera = { center: LatLng; zoom: number };

export type CameraPath = (progress: number) => Camera | undefined;

const SAMPLES_PER_SECOND = 60;
const LOOK_AROUND_SECONDS = 0.8;
const ZOOM_IN_LEVELS = 2;
const MIN_ZOOM = 3;
const MAX_ZOOM = 17;
const ZOOM_TRANSITION_MS = 1000;
const FLIGHT_VIEWPORT_RATIO = 0.8;
const LONG_FLIGHT_ZOOM_IN_LEVELS = 1;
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

const flightZoom = (segment: RouteSegment, viewportPx: number) => {
  const { distances, points } = segment;
  const meters = (distances.at(-1) ?? 0) - (distances[0] ?? 0);
  if (meters <= 0) {
    return MAX_ZOOM;
  }
  const lat = ((points[0]?.lat ?? 0) + (points.at(-1)?.lat ?? 0)) / 2;
  const zoomIn = isLongFlight(segment) ? LONG_FLIGHT_ZOOM_IN_LEVELS : 0;
  const zoom = Math.log2(
    (EQUATOR_METERS_PER_PIXEL *
      Math.cos((lat * Math.PI) / 180) *
      viewportPx *
      FLIGHT_VIEWPORT_RATIO) /
      meters,
  );
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom) + zoomIn));
};

const easeInOut = (ratio: number) => ratio * ratio * (3 - 2 * ratio);

type ZoomChange = { at: number; from: number; to: number };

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
  const transitionProgress = ZOOM_TRANSITION_MS / Math.max(1, playbackMs);
  const legs: { at: number; segmentIndex: number }[] = [];
  const groundZooms: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const progress = index / (count - 1);
    const segmentIndex = positionAt(route, pace(progress))?.segmentIndex ?? 0;
    if (legs.at(-1)?.segmentIndex !== segmentIndex) {
      legs.push({ at: progress, segmentIndex });
    }
    const segment = route.segments[segmentIndex];
    if (segment && !isFlight(segment)) {
      groundZooms.push(fitZoom(route, pace, progress, windowProgress, viewportPx));
    }
  }
  const groundZoom = Math.min(MAX_ZOOM, Math.floor(median(groundZooms)) + ZOOM_IN_LEVELS);
  const changes: ZoomChange[] = [];

  const zoomAt = (progress: number) => {
    const change = changes.findLast(({ at }) => at <= progress) ?? changes[0];
    if (!change) {
      return groundZoom;
    }
    const ratio = Math.min(1, Math.max(0, (progress - change.at) / transitionProgress));
    return change.from + (change.to - change.from) * easeInOut(ratio);
  };

  for (const { at, segmentIndex } of legs) {
    const segment = route.segments[segmentIndex];
    const to =
      segment && isFlight(segment)
        ? Math.min(groundZoom, flightZoom(segment, viewportPx))
        : groundZoom;
    if (changes.at(-1)?.to !== to) {
      changes.push({ at, from: changes.length > 0 ? zoomAt(at) : to, to });
    }
  }

  return (progress) => {
    const position = positionAt(route, pace(progress));
    return position && { center: position.point, zoom: zoomAt(progress) };
  };
};
