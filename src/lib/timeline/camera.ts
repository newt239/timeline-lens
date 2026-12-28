import { fromWorld, haversineMeters, toWorld } from "#/lib/geo";
import { holdArea, planAreas } from "#/lib/timeline/areas";
import { isFlight, isLongFlight, positionAt } from "#/lib/timeline/route";

import type { LatLng } from "#/lib/geo";
import type { AreaSample } from "#/lib/timeline/areas";
import type { HomeZone } from "#/lib/timeline/home-zone";
import type { Pace, Playback, Route, RouteSegment } from "#/lib/timeline/route";

export type Camera = { center: LatLng; zoom: number };

export type Viewport = { width: number; height: number };

export type CameraOptions = {
  isSteady: boolean;
  viewport: Viewport;
  zoomOffset: number;
  referenceShortSidePx?: number;
  hiddenZones?: HomeZone[];
};

export type CameraPath = (progress: number) => Camera | undefined;

const FRAMES_PER_SECOND = 60;
const MAX_SAMPLES = 3600;
const LOOK_AROUND_SECONDS = 0.8;
const ZOOM_IN_LEVELS = 1;
const MIN_ZOOM = 3;
const MAX_ZOOM = 17;
const ZOOM_TRANSITION_MS = 1000;
const FLIGHT_VIEWPORT_RATIO = 0.8;
const LONG_FLIGHT_ZOOM_IN_LEVELS = 1;
const TILE_SIZE = 256;
const DAY_MS = 86_400_000;
const AREA_REACH_RATIO = 0.75;
const OVERVIEW_VIEWPORT_RATIO = 0.85;
const MIN_OVERVIEW_ZOOM = 1;
const ZONE_VIEWPORT_RATIO = 0.6;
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

const zoneZoom = ({ center, radiusMeters }: HomeZone, viewportPx: number) => {
  const metersPerPixel = (2 * radiusMeters) / (viewportPx * ZONE_VIEWPORT_RATIO);
  const zoom = Math.log2(
    (EQUATOR_METERS_PER_PIXEL * Math.cos((center.lat * Math.PI) / 180)) / metersPerPixel,
  );
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.floor(zoom)));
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

type FlightZoom = { start: number; end: number; enter: number; cruise: number; exit: number };

export const planCameraPath = (
  route: Route,
  { durationMs: playbackMs, pace, segmentStarts }: Playback,
  {
    isSteady,
    viewport: actualViewport,
    zoomOffset,
    referenceShortSidePx,
    hiddenZones = [],
  }: CameraOptions,
): CameraPath => {
  if (route.segments.length === 0) {
    return () => {};
  }
  const shortSidePx = Math.min(actualViewport.width, actualViewport.height);
  const density =
    referenceShortSidePx !== undefined && shortSidePx > 0 ? shortSidePx / referenceShortSidePx : 1;
  const densityZoom = Math.log2(density);
  const viewport = {
    height: actualViewport.height / density,
    width: actualViewport.width / density,
  };
  const viewportPx = Math.min(viewport.width, viewport.height);
  const frameCount = Math.max(1, Math.round((playbackMs / 1000) * FRAMES_PER_SECOND));
  const sampleCount = Math.min(MAX_SAMPLES, frameCount);
  const windowProgress = (LOOK_AROUND_SECONDS * 1000) / Math.max(1, playbackMs);
  const transitionProgress = ZOOM_TRANSITION_MS / Math.max(1, playbackMs);
  const legs = segmentStarts
    .map((at, segmentIndex) => ({ at, segmentIndex }))
    .filter(({ at }, index) => (segmentStarts[index + 1] ?? 1) - at >= 1 / frameCount);
  const groundZooms: number[] = [];
  const groundSamples: AreaSample[] = [];
  const visitedZones = new Set<HomeZone>();
  for (let index = 0; index <= sampleCount; index += 1) {
    const progress = index / sampleCount;
    const position = positionAt(route, pace(progress));
    const segment = position && route.segments[position.segmentIndex];
    if (segment && !isFlight(segment)) {
      groundSamples.push({
        day: Math.floor(position.time / DAY_MS),
        point: toWorld(position.point),
      });
      if (segment.hiddenZone === undefined) {
        groundZooms.push(fitZoom(route, pace, progress, windowProgress, viewportPx));
      } else {
        const zone = hiddenZones[segment.hiddenZone];
        if (zone) {
          visitedZones.add(zone);
        }
      }
    }
  }
  const baseZoom =
    groundZooms.length > 0 || visitedZones.size === 0
      ? Math.min(MAX_ZOOM, Math.floor(median(groundZooms)) + ZOOM_IN_LEVELS)
      : Math.min(...[...visitedZones].map((zone) => zoneZoom(zone, viewportPx)));
  const groundZoom = Math.max(MIN_ZOOM, baseZoom + zoomOffset);
  const pixels = TILE_SIZE * 2 ** groundZoom;
  const reach = {
    x: (viewport.width * AREA_REACH_RATIO) / 2 / pixels,
    y: (viewport.height * AREA_REACH_RATIO) / 2 / pixels,
  };
  const areas = isSteady && viewportPx > 0 ? planAreas(groundSamples, reach) : [];
  const legZooms = legs.map(({ segmentIndex }) => {
    const segment = route.segments[segmentIndex];
    return segment && isFlight(segment)
      ? Math.min(groundZoom, flightZoom(segment, viewportPx))
      : groundZoom;
  });
  const flights = legs.flatMap(({ at, segmentIndex }, index): FlightZoom[] => {
    const segment = route.segments[segmentIndex];
    if (!segment || !isFlight(segment)) {
      return [];
    }
    const level = legZooms[index] ?? groundZoom;
    const outside = groundZooms.length > 0 ? groundZoom : level;
    const enter = Math.max(level, legZooms[index - 1] ?? outside);
    const exit = Math.max(level, legZooms[index + 1] ?? outside);
    const end = legs[index + 1]?.at ?? 1;
    const depth = Math.min(1, (end - at) / transitionProgress);
    const cruise = level + (Math.min(enter, exit) - level) * (1 - depth);
    return [{ cruise, end, enter, exit, start: at }];
  });

  const zoomAt = (progress: number) => {
    const flight = flights.find(({ start, end }) => start <= progress && progress <= end);
    if (!flight) {
      return groundZoom;
    }
    const { cruise, end, enter, exit, start } = flight;
    const isLeaving = progress - start < end - progress;
    const edge = isLeaving ? enter : exit;
    const gap = isLeaving ? progress - start : end - progress;
    const length = Math.min(transitionProgress, (end - start) / 2);
    const ratio = length > 0 ? Math.min(1, gap / length) : 0;
    return edge + (cruise - edge) * easeInOut(ratio);
  };

  return (progress) => {
    const position = positionAt(route, pace(progress));
    return (
      position && {
        center: fromWorld(holdArea(areas, reach, toWorld(position.point))),
        zoom: zoomAt(progress) + densityZoom,
      }
    );
  };
};

export const planOverview = (
  route: Route,
  from: Camera,
  viewport: Viewport,
): ((ratio: number) => Camera) => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const { points } of route.segments) {
    for (const point of points) {
      const { x, y } = toWorld(point);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  const scale = Math.min(viewport.width / (maxX - minX), viewport.height / (maxY - minY));
  const fitted = Math.log2((scale * OVERVIEW_VIEWPORT_RATIO) / TILE_SIZE);
  const zoom = Math.min(from.zoom, Math.max(MIN_OVERVIEW_ZOOM, fitted));
  const start = toWorld(from.center);
  const end = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  const growth = 2 ** (from.zoom - zoom) - 1;

  return (ratio) => {
    const eased = easeInOut(ratio);
    const pan = growth > 0 ? (2 ** ((from.zoom - zoom) * eased) - 1) / growth : eased;
    return {
      center: fromWorld({
        x: start.x + (end.x - start.x) * pan,
        y: start.y + (end.y - start.y) * pan,
      }),
      zoom: from.zoom + (zoom - from.zoom) * eased,
    };
  };
};
