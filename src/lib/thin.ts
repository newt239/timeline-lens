import { toWorld } from "#/lib/geo";

import type { LatLng } from "#/lib/geo";

const TILE_SIZE = 256;

export type WorldBounds = { minX: number; minY: number; maxX: number; maxY: number };

export type GridView = { bounds: WorldBounds; cellSize: number };

export type PreparedLine<T> = {
  item: T;
  group: string;
  points: LatLng[];
  xs: Float64Array;
  ys: Float64Array;
  bounds: WorldBounds;
};

export type ThinEdge<T> = {
  from: LatLng;
  to: LatLng;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  group: string;
  item: T;
  count: number;
};

export type PointCluster<T> = {
  point: LatLng;
  x: number;
  y: number;
  item: T;
  count: number;
  weight: number;
};

const intersects = (a: WorldBounds, b: WorldBounds) =>
  a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;

const EARTH_CIRCUMFERENCE_METERS = 40_075_016.686;

export const cellSizeAt = (zoom: number, lat: number, cellPx: number, cellMeters = 0) =>
  Math.max(
    cellPx / (TILE_SIZE * 2 ** zoom),
    cellMeters / (EARTH_CIRCUMFERENCE_METERS * Math.cos((lat * Math.PI) / 180)),
  );

const LINE_CELL_PX = 3;
const LINE_CELL_METERS = 20;

export const lineCellSize = (zoom: number, lat: number) =>
  cellSizeAt(zoom, lat, LINE_CELL_PX, LINE_CELL_METERS);

const ROUTE_CELL_PX = 6;
const ROUTE_CELL_METERS = 40;

export const routeCellSize = (zoom: number, lat: number) =>
  cellSizeAt(zoom, lat, ROUTE_CELL_PX, ROUTE_CELL_METERS);

export const containsBounds = (outer: WorldBounds, inner: WorldBounds) =>
  outer.minX <= inner.minX &&
  inner.maxX <= outer.maxX &&
  outer.minY <= inner.minY &&
  inner.maxY <= outer.maxY;

export const prepareLines = <T>(
  items: T[],
  pointsOf: (item: T) => LatLng[],
  groupOf: (item: T) => string,
): PreparedLine<T>[] =>
  items.flatMap((item) => {
    const points = pointsOf(item);
    if (points.length < 2) {
      return [];
    }
    const xs = new Float64Array(points.length);
    const ys = new Float64Array(points.length);
    const bounds = { maxX: -Infinity, maxY: -Infinity, minX: Infinity, minY: Infinity };
    for (const [index, point] of points.entries()) {
      const { x, y } = toWorld(point);
      xs[index] = x;
      ys[index] = y;
      bounds.minX = Math.min(bounds.minX, x);
      bounds.minY = Math.min(bounds.minY, y);
      bounds.maxX = Math.max(bounds.maxX, x);
      bounds.maxY = Math.max(bounds.maxY, y);
    }
    return [{ bounds, group: groupOf(item), item, points, xs, ys }];
  });

type Cell = { key: number; point: LatLng; x: number; y: number };

type EdgeState<T> = ThinEdge<T> & { lastLine: number; votes: number };

const ROW_SPAN = 2 ** 26;

const cellKeyOf = (x: number, y: number, size: number) =>
  Math.floor(x / size) * ROW_SPAN + Math.floor(y / size);

const addEdge = <T>(
  edges: Map<number, Map<number, EdgeState<T>>>,
  [from, to]: [Cell, Cell],
  line: PreparedLine<T>,
  lineIndex: number,
) => {
  let row = edges.get(from.key);
  if (!row) {
    row = new Map();
    edges.set(from.key, row);
  }
  const edge = row.get(to.key);
  if (!edge) {
    row.set(to.key, {
      count: 1,
      from: from.point,
      fromX: from.x,
      fromY: from.y,
      group: line.group,
      item: line.item,
      lastLine: lineIndex,
      to: to.point,
      toX: to.x,
      toY: to.y,
      votes: 1,
    });
    return;
  }
  if (edge.lastLine === lineIndex) {
    return;
  }
  edge.lastLine = lineIndex;
  edge.count += 1;
  if (edge.group === line.group) {
    edge.votes += 1;
  } else if (edge.votes === 0) {
    edge.group = line.group;
    edge.votes = 1;
  } else {
    edge.votes -= 1;
  }
  if (edge.group === line.group) {
    edge.item = line.item;
  }
};

type Vertex = { x: number; y: number; point: LatLng };

const MAX_FILL_STEPS = 64;

const fillBetween = (from: Vertex, to: Vertex, size: number): Vertex[] => {
  const steps = Math.ceil(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) / size);
  if (steps <= 1 || steps > MAX_FILL_STEPS) {
    return [to];
  }
  return Array.from({ length: steps }, (_, index) => {
    if (index === steps - 1) {
      return to;
    }
    const ratio = (index + 1) / steps;
    return {
      point: {
        lat: from.point.lat + (to.point.lat - from.point.lat) * ratio,
        lng: from.point.lng + (to.point.lng - from.point.lng) * ratio,
      },
      x: from.x + (to.x - from.x) * ratio,
      y: from.y + (to.y - from.y) * ratio,
    };
  });
};

const createCells = (size: number) => {
  const cells = new Map<number, Cell>();
  return (vertex: Vertex): Cell => {
    const key = cellKeyOf(vertex.x, vertex.y, size);
    let cell = cells.get(key);
    if (!cell) {
      cell = { key, point: vertex.point, x: vertex.x, y: vertex.y };
      cells.set(key, cell);
    }
    return cell;
  };
};

export const thinLines = <T>(lines: PreparedLine<T>[], view: GridView): ThinEdge<T>[] => {
  const size = view.cellSize;
  const { bounds } = view;
  const cells = new Map<number, Cell>();
  const edges = new Map<number, Map<number, EdgeState<T>>>();
  const cellAt = (line: PreparedLine<T>, index: number, key: number): Cell => {
    let cell = cells.get(key);
    if (!cell) {
      cell = { key, point: line.points[index]!, x: line.xs[index]!, y: line.ys[index]! };
      cells.set(key, cell);
    }
    return cell;
  };
  for (const [lineIndex, line] of lines.entries()) {
    if (!intersects(line.bounds, bounds)) {
      continue;
    }
    const { xs, ys } = line;
    let previous: Cell | undefined;
    let previousKey = Number.NaN;
    let previousX = xs[0]!;
    let previousY = ys[0]!;
    for (let index = 0; index < xs.length; index += 1) {
      const x = xs[index]!;
      const y = ys[index]!;
      const isVisible =
        Math.min(x, previousX) <= bounds.maxX &&
        Math.max(x, previousX) >= bounds.minX &&
        Math.min(y, previousY) <= bounds.maxY &&
        Math.max(y, previousY) >= bounds.minY;
      previousX = x;
      previousY = y;
      if (!isVisible) {
        previous = undefined;
        previousKey = Number.NaN;
        continue;
      }
      const key = cellKeyOf(x, y, size);
      if (key === previousKey) {
        continue;
      }
      const current = cellAt(line, index, key);
      if (previous) {
        addEdge(
          edges,
          previous.key < current.key ? [previous, current] : [current, previous],
          line,
          lineIndex,
        );
      }
      previous = current;
      previousKey = key;
    }
  }
  return [...edges.values()].flatMap((row): ThinEdge<T>[] => [...row.values()]);
};

export const clusterPoints = <T>(
  items: T[],
  pointOf: (item: T) => LatLng,
  weightOf: (item: T) => number,
  view: GridView,
): PointCluster<T>[] => {
  const size = view.cellSize;
  const cells = new Map<string, PointCluster<T> & { best: number }>();
  for (const item of items) {
    const point = pointOf(item);
    const { x, y } = toWorld(point);
    if (x < view.bounds.minX || x > view.bounds.maxX) {
      continue;
    }
    if (y < view.bounds.minY || y > view.bounds.maxY) {
      continue;
    }
    const weight = weightOf(item);
    const key = `${Math.floor(x / size)}:${Math.floor(y / size)}`;
    const cell = cells.get(key);
    if (cell) {
      cell.count += 1;
      cell.weight += weight;
      if (weight >= cell.best) {
        Object.assign(cell, { best: weight, item, point, x, y });
      }
    } else {
      cells.set(key, { best: weight, count: 1, item, point, weight, x, y });
    }
  }

  const accepted = new Map<string, PointCluster<T>[]>();
  const clusters: PointCluster<T>[] = [];
  for (const { best: _, ...candidate } of [...cells.values()].toSorted(
    (a, b) => b.weight - a.weight,
  )) {
    const column = Math.floor(candidate.x / size);
    const row = Math.floor(candidate.y / size);
    let target: PointCluster<T> | undefined;
    for (let dx = -1; dx <= 1 && !target; dx += 1) {
      for (let dy = -1; dy <= 1 && !target; dy += 1) {
        target = accepted
          .get(`${column + dx}:${row + dy}`)
          ?.find((cluster) => Math.hypot(cluster.x - candidate.x, cluster.y - candidate.y) < size);
      }
    }
    if (target) {
      target.count += candidate.count;
      target.weight += candidate.weight;
      continue;
    }
    clusters.push(candidate);
    const key = `${column}:${row}`;
    accepted.set(key, [...(accepted.get(key) ?? []), candidate]);
  }
  return clusters;
};

export const nearestEdge = <T>(
  edges: ThinEdge<T>[],
  x: number,
  y: number,
  maxDistance: number,
): ThinEdge<T> | undefined => {
  let best: ThinEdge<T> | undefined;
  let bestDistance = maxDistance;
  for (const edge of edges) {
    const dx = edge.toX - edge.fromX;
    const dy = edge.toY - edge.fromY;
    const lengthSquared = dx * dx + dy * dy;
    const ratio =
      lengthSquared > 0
        ? Math.min(1, Math.max(0, ((x - edge.fromX) * dx + (y - edge.fromY) * dy) / lengthSquared))
        : 0;
    const distance = Math.hypot(x - (edge.fromX + dx * ratio), y - (edge.fromY + dy * ratio));
    if (distance <= bestDistance) {
      best = edge;
      bestDistance = distance;
    }
  }
  return best;
};

export const worldBoundsOf = (corners: LatLng[], padding: number): WorldBounds => {
  const worlds = corners.map(toWorld);
  const minX = Math.min(...worlds.map((world) => world.x));
  const maxX = Math.max(...worlds.map((world) => world.x));
  const minY = Math.min(...worlds.map((world) => world.y));
  const maxY = Math.max(...worlds.map((world) => world.y));
  const padX = (maxX - minX) * padding;
  const padY = (maxY - minY) * padding;
  return { maxX: maxX + padX, maxY: maxY + padY, minX: minX - padX, minY: minY - padY };
};

export const thinSequence = (
  lines: LatLng[][],
  groups: string[],
  cellSize: number,
): LatLng[][][] => {
  const cellOf = createCells(cellSize);
  const edges = new Map<number, Map<number, string>>();
  const claim = (a: number, b: number, group: string) => {
    const [low, high] = a < b ? [a, b] : [b, a];
    let row = edges.get(low);
    if (!row) {
      row = new Map();
      edges.set(low, row);
    }
    if (row.get(high) === group) {
      return false;
    }
    row.set(high, group);
    return true;
  };
  const vertexOf = (point: LatLng): Vertex => ({ point, ...toWorld(point) });
  return lines.map((points, lineIndex) => {
    const group = groups[lineIndex] ?? "";
    const runs: LatLng[][] = [];
    if (points.length === 0) {
      return runs;
    }
    let run: LatLng[] | undefined;
    let tail: LatLng | undefined;
    const endRun = () => {
      if (run && tail) {
        run.push(tail);
      }
      run = undefined;
      tail = undefined;
    };
    let last = vertexOf(points[0]!);
    let previous = cellOf(last);
    for (const point of points.slice(1)) {
      const next = vertexOf(point);
      for (const vertex of fillBetween(last, next, cellSize)) {
        const current = cellOf(vertex);
        if (current === previous) {
          continue;
        }
        if (claim(previous.key, current.key, group)) {
          if (!run) {
            run = [previous.point];
            runs.push(run);
          }
          tail = current.point;
          if (vertex === next) {
            run.push(tail);
            tail = undefined;
          }
        } else {
          endRun();
        }
        previous = current;
      }
      last = next;
    }
    endRun();
    return runs;
  });
};
