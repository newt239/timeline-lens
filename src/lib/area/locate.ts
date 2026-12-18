import type { LatLng } from "#/lib/geo";

type SourceArea = [code: string, prefecture: string, name: string, polygons: number[][][]];

export type AreaSource = {
  arcs: number[][];
  areas: SourceArea[];
  scale: [number, number];
  translate: [number, number];
};

export type Area = { code: string; prefecture: string; name: string };

type Bounds = { west: number; south: number; east: number; north: number };

type IndexedArea = { area: Area; bounds: Bounds; polygons: Float64Array[][] };

export type AreaLocator = (point: LatLng) => Area | undefined;

const CELL_DEGREES = 0.25;

const NEAREST_LIMIT_DEGREES = 0.02;

const decodeArcs = ({ arcs, scale, translate }: AreaSource) =>
  arcs.map((arc) => {
    const decoded = new Float64Array(arc.length);
    let x = 0;
    let y = 0;
    for (let index = 0; index < arc.length; index += 2) {
      x += arc[index]!;
      y += arc[index + 1]!;
      decoded[index] = x * scale[0] + translate[0];
      decoded[index + 1] = y * scale[1] + translate[1];
    }
    return decoded;
  });

const buildRing = (indices: number[], arcs: Float64Array[]) => {
  const coordinates: number[] = [];
  for (const index of indices) {
    const isReversed = index < 0;
    const arc = arcs[isReversed ? -index - 1 : index]!;
    const count = arc.length / 2;
    for (let step = coordinates.length > 0 ? 1 : 0; step < count; step++) {
      const point = isReversed ? count - 1 - step : step;
      coordinates.push(arc[point * 2]!, arc[point * 2 + 1]!);
    }
  }
  return Float64Array.from(coordinates);
};

const ringBounds = (rings: Float64Array[]): Bounds => {
  const bounds = { east: -Infinity, north: -Infinity, south: Infinity, west: Infinity };
  for (const ring of rings) {
    for (let index = 0; index < ring.length; index += 2) {
      bounds.west = Math.min(bounds.west, ring[index]!);
      bounds.east = Math.max(bounds.east, ring[index]!);
      bounds.south = Math.min(bounds.south, ring[index + 1]!);
      bounds.north = Math.max(bounds.north, ring[index + 1]!);
    }
  }
  return bounds;
};

const isInsidePolygon = (rings: Float64Array[], { lat, lng }: LatLng) => {
  let isInside = false;
  for (const ring of rings) {
    const count = ring.length / 2;
    for (let current = 0, previous = count - 1; current < count; previous = current++) {
      const x1 = ring[current * 2]!;
      const y1 = ring[current * 2 + 1]!;
      const x2 = ring[previous * 2]!;
      const y2 = ring[previous * 2 + 1]!;
      if (y1 > lat !== y2 > lat && lng < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) {
        isInside = !isInside;
      }
    }
  }
  return isInside;
};

const segmentDistance = (point: LatLng, x1: number, y1: number, x2: number, y2: number) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  const ratio =
    lengthSquared === 0
      ? 0
      : Math.min(1, Math.max(0, ((point.lng - x1) * dx + (point.lat - y1) * dy) / lengthSquared));
  return Math.hypot(x1 + ratio * dx - point.lng, y1 + ratio * dy - point.lat);
};

const distanceToEdge = (rings: Float64Array[], point: LatLng) => {
  let nearest = Infinity;
  for (const ring of rings) {
    for (let index = 2; index < ring.length; index += 2) {
      nearest = Math.min(
        nearest,
        segmentDistance(point, ring[index - 2]!, ring[index - 1]!, ring[index]!, ring[index + 1]!),
      );
    }
  }
  return nearest;
};

const cellKey = (column: number, row: number) => `${column}:${row}`;

const toCell = (degrees: number) => Math.floor(degrees / CELL_DEGREES);

export const createAreaLocator = (source: AreaSource): AreaLocator => {
  const arcs = decodeArcs(source);
  const grid = new Map<string, IndexedArea[]>();
  for (const [code, prefecture, name, polygons] of source.areas) {
    const decoded = polygons.map((polygon) => polygon.map((ring) => buildRing(ring, arcs)));
    const indexed: IndexedArea = {
      area: { code, name, prefecture },
      bounds: ringBounds(decoded.flat()),
      polygons: decoded,
    };
    const { west, south, east, north } = indexed.bounds;
    for (let column = toCell(west); column <= toCell(east); column++) {
      for (let row = toCell(south); row <= toCell(north); row++) {
        const key = cellKey(column, row);
        grid.set(key, [...(grid.get(key) ?? []), indexed]);
      }
    }
  }
  const nearbyAreas = (point: LatLng) => {
    const areas = new Set<IndexedArea>();
    for (const lng of [point.lng - NEAREST_LIMIT_DEGREES, point.lng + NEAREST_LIMIT_DEGREES]) {
      for (const lat of [point.lat - NEAREST_LIMIT_DEGREES, point.lat + NEAREST_LIMIT_DEGREES]) {
        for (const area of grid.get(cellKey(toCell(lng), toCell(lat))) ?? []) {
          areas.add(area);
        }
      }
    }
    return areas;
  };
  return (point) => {
    const candidates = grid.get(cellKey(toCell(point.lng), toCell(point.lat))) ?? [];
    const containing = candidates.find(
      ({ bounds, polygons }) =>
        point.lng >= bounds.west &&
        point.lng <= bounds.east &&
        point.lat >= bounds.south &&
        point.lat <= bounds.north &&
        polygons.some((rings) => isInsidePolygon(rings, point)),
    );
    if (containing) {
      return containing.area;
    }
    let nearest: { area: Area; distance: number } | undefined;
    for (const { area, polygons } of nearbyAreas(point)) {
      const distance = distanceToEdge(polygons.flat(), point);
      if (distance <= NEAREST_LIMIT_DEGREES && distance < (nearest?.distance ?? Infinity)) {
        nearest = { area, distance };
      }
    }
    return nearest?.area;
  };
};
