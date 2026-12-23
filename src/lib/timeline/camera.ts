import { haversineMeters } from "#/lib/geo";
import { isFlight, positionAt } from "#/lib/timeline/route";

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

const flightZoom = ({ distances, points }: RouteSegment, viewportPx: number) => {
  const meters = (distances.at(-1) ?? 0) - (distances[0] ?? 0);
  if (meters <= 0) {
    return MAX_ZOOM;
  }
  const lat = ((points[0]?.lat ?? 0) + (points.at(-1)?.lat ?? 0)) / 2;
  const zoom = Math.log2(
    (EQUATOR_METERS_PER_PIXEL *
      Math.cos((lat * Math.PI) / 180) *
      viewportPx *
      FLIGHT_VIEWPORT_RATIO) /
      meters,
  );
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom)));
};

const easeInOut = (ratio: number) => ratio * ratio * (3 - 2 * ratio);

type FlightSpan = { start: number; end: number; zoom: number };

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
  const flights = new Map<number, FlightSpan>();
  const groundZooms: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const progress = index / (count - 1);
    const segmentIndex = positionAt(route, pace(progress))?.segmentIndex ?? 0;
    const segment = route.segments[segmentIndex];
    if (segment && isFlight(segment)) {
      const flight = flights.get(segmentIndex);
      if (flight) {
        flight.end = progress;
      } else {
        flights.set(segmentIndex, {
          end: progress,
          start: progress,
          zoom: flightZoom(segment, viewportPx),
        });
      }
    } else {
      groundZooms.push(fitZoom(route, pace, progress, windowProgress, viewportPx));
    }
  }
  const groundZoom = Math.min(MAX_ZOOM, Math.floor(median(groundZooms)) + ZOOM_IN_LEVELS);
  const spans = [...flights.values()].filter((flight) => flight.zoom < groundZoom);

  const zoomAt = (progress: number) => {
    let zoom = groundZoom;
    for (const flight of spans) {
      const gap = Math.max(0, flight.start - progress, progress - flight.end);
      if (gap < transitionProgress) {
        const eased = easeInOut(gap / transitionProgress);
        zoom = Math.min(zoom, flight.zoom + (groundZoom - flight.zoom) * eased);
      }
    }
    return zoom;
  };

  return (progress) => {
    const position = positionAt(route, pace(progress));
    return position && { center: position.point, zoom: zoomAt(progress) };
  };
};
