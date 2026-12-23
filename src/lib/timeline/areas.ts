import type { WorldPoint } from "#/lib/geo";

export type AreaSample = { point: WorldPoint; day: number };

type Area = { center: WorldPoint; outer: number };

type Cell = { x: number; y: number; days: Set<number>; samples: AreaSample[] };

const CELLS_PER_REACH = 3;
const NEIGHBOR_CELLS = 2;
const MIN_SHARE = 0.2;
const MIN_DAYS = 3;
const MIN_SPACING = 6;
const MAX_OUTER = 3;

const middleOf = (samples: AreaSample[], reach: WorldPoint) => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const { point } of samples) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  return {
    center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
    isWithinReach: maxX - minX <= 2 * reach.x && maxY - minY <= 2 * reach.y,
  };
};

const distanceBetween = (from: WorldPoint, to: WorldPoint, reach: WorldPoint) =>
  (((to.x - from.x) / reach.x) ** 4 + ((to.y - from.y) / reach.y) ** 4) ** 0.25;

const findCenters = (samples: AreaSample[], reach: WorldPoint): WorldPoint[] => {
  if (samples.length === 0) {
    return [];
  }
  const whole = middleOf(samples, reach);
  if (whole.isWithinReach) {
    return [whole.center];
  }
  const cells = new Map<string, Cell>();
  for (const sample of samples) {
    const x = Math.floor((sample.point.x / reach.x) * CELLS_PER_REACH);
    const y = Math.floor((sample.point.y / reach.y) * CELLS_PER_REACH);
    const key = `${x}/${y}`;
    const cell = cells.get(key) ?? { days: new Set(), samples: [], x, y };
    cell.days.add(sample.day);
    cell.samples.push(sample);
    cells.set(key, cell);
  }
  const candidates = [...cells.values()]
    .map(({ x, y }) => {
      const neighbors: Cell[] = [];
      for (let dx = -NEIGHBOR_CELLS; dx <= NEIGHBOR_CELLS; dx += 1) {
        for (let dy = -NEIGHBOR_CELLS; dy <= NEIGHBOR_CELLS; dy += 1) {
          const neighbor = cells.get(`${x + dx}/${y + dy}`);
          if (neighbor) {
            neighbors.push(neighbor);
          }
        }
      }
      return { count: neighbors.reduce((sum, cell) => sum + cell.samples.length, 0), neighbors };
    })
    .toSorted((a, b) => b.count - a.count);

  const centers: WorldPoint[] = [];
  for (const { count, neighbors } of candidates) {
    const { center } = middleOf(
      neighbors.flatMap((cell) => cell.samples),
      reach,
    );
    const days = new Set(neighbors.flatMap((cell) => [...cell.days]));
    if (
      (count >= samples.length * MIN_SHARE || days.size >= MIN_DAYS) &&
      centers.every((other) => distanceBetween(other, center, reach) >= MIN_SPACING)
    ) {
      centers.push(center);
    }
  }
  return centers;
};

export const planAreas = (samples: AreaSample[], reach: WorldPoint): Area[] => {
  const centers = findCenters(samples, reach);
  return centers.map((center) => ({
    center,
    outer: centers.reduce(
      (outer, other) =>
        other === center ? outer : Math.min(outer, distanceBetween(center, other, reach) / 2),
      MAX_OUTER,
    ),
  }));
};

const markerOffset = (distance: number, outer: number) => {
  if (distance <= 1) {
    return distance;
  }
  if (distance >= outer) {
    return 0;
  }
  const span = outer - 1;
  const ratio = (distance - 1) / span;
  return 2 * ratio ** 3 - 3 * ratio ** 2 + 1 + span * (ratio ** 3 - 2 * ratio ** 2 + ratio);
};

export const holdArea = (areas: Area[], reach: WorldPoint, point: WorldPoint): WorldPoint => {
  for (const { center, outer } of areas) {
    const distance = distanceBetween(center, point, reach);
    if (distance < outer) {
      const ratio = distance > 0 ? markerOffset(distance, outer) / distance : 1;
      return {
        x: point.x - (point.x - center.x) * ratio,
        y: point.y - (point.y - center.y) * ratio,
      };
    }
  }
  return point;
};
