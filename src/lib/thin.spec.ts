import { expect, test } from "vite-plus/test";

import { toWorld } from "#/lib/geo";
import {
  cellSizeAt,
  clusterPoints,
  lineCellSize,
  nearestEdge,
  prepareLines,
  thinLines,
  thinSequence,
} from "#/lib/thin";

const WORLD = { maxX: 1, maxY: 1, minX: 0, minY: 0 };

const line = (id: string, group: string, lngs: number[]) => ({
  group,
  id,
  points: lngs.map((lng) => ({ lat: 35, lng })),
});

test("同じ所を通る線は区間ごとに一つにまとめ、多数派の種類と通った回数を残す", () => {
  const lines = prepareLines(
    [
      line("a", "WALKING", [139.7, 139.71, 139.72]),
      line("b", "IN_TRAIN", [139.7, 139.71, 139.72]),
      line("c", "IN_TRAIN", [139.700_001, 139.710_001, 139.720_001]),
    ],
    (item) => item.points,
    (item) => item.group,
  );
  const edges = thinLines(lines, { bounds: WORLD, cellSize: cellSizeAt(14, 35, 3) });

  expect(edges).toHaveLength(2);
  for (const edge of edges) {
    expect(edge.count).toBe(3);
    expect(edge.group).toBe("IN_TRAIN");
    expect(edge.item.id).toBe("c");
  }
});

test("拡大すると細かな違いを残し、表示範囲の外の線は含めない", () => {
  const lines = prepareLines(
    [line("a", "WALKING", [139.7, 139.71]), line("b", "WALKING", [139.700_5, 139.710_5])],
    (item) => item.points,
    (item) => item.group,
  );
  expect(thinLines(lines, { bounds: WORLD, cellSize: cellSizeAt(18, 35, 3) })).toHaveLength(2);

  const outside = toWorld({ lat: 35, lng: 140 });
  expect(
    thinLines(lines, {
      bounds: { maxX: outside.x + 0.001, maxY: 1, minX: outside.x, minY: 0 },
      cellSize: cellSizeAt(18, 35, 3),
    }),
  ).toHaveLength(0);
});

test("拡大しても一定の距離より近い線はまとめる", () => {
  const lines = prepareLines(
    [line("a", "WALKING", [139.7, 139.71]), line("b", "WALKING", [139.700_05, 139.710_05])],
    (item) => item.points,
    (item) => item.group,
  );
  expect(thinLines(lines, { bounds: WORLD, cellSize: cellSizeAt(18, 35, 3, 20) })).toHaveLength(1);
});

test("近い点は長く滞在した点を代表にして一つにまとめる", () => {
  const visits = [
    { id: "short", location: { lat: 35, lng: 139.7 }, ms: 1 },
    { id: "long", location: { lat: 35, lng: 139.700_1 }, ms: 10 },
    { id: "far", location: { lat: 35, lng: 139.8 }, ms: 3 },
  ];
  const clusters = clusterPoints(
    visits,
    (visit) => visit.location,
    (visit) => visit.ms,
    { bounds: WORLD, cellSize: cellSizeAt(12, 35, 18) },
  );

  expect(clusters.map(({ item, count, weight }) => [item.id, count, weight])).toStrictEqual([
    ["long", 2, 11],
    ["far", 1, 3],
  ]);
});

test("押した位置に最も近い区間を選ぶ", () => {
  const lines = prepareLines(
    [line("a", "WALKING", [139.7, 139.71]), line("b", "WALKING", [139.8, 139.81])],
    (item) => item.points,
    (item) => item.group,
  );
  const edges = thinLines(lines, { bounds: WORLD, cellSize: cellSizeAt(14, 35, 3) });
  const { x, y } = toWorld({ lat: 35, lng: 139.805 });

  expect(nearestEdge(edges, x, y, 0.001)?.item.id).toBe("b");
  expect(nearestEdge(edges, x, y + 0.01, 0.001)).toBeUndefined();
});

test("時刻順に、先に通った区間と重なる部分だけを省き、ほかは残す", () => {
  const along = (from: number, to: number) =>
    Array.from({ length: 11 }, (_, index) => ({ lat: 35, lng: from + ((to - from) * index) / 10 }));
  const [first, repeat, extended, elsewhere] = thinSequence(
    [along(139.7, 139.71), along(139.7, 139.71), along(139.7, 139.72), along(139.8, 139.81)],
    ["train", "train", "train", "train"],
    lineCellSize(15, 35),
  );

  expect(first).toHaveLength(1);
  expect(first?.[0]?.[0]?.lng).toBeCloseTo(139.7, 6);
  expect(first?.[0]?.at(-1)?.lng).toBeCloseTo(139.71, 6);
  expect(repeat).toStrictEqual([]);
  expect(extended).toHaveLength(1);
  expect(extended?.[0]?.[0]?.lng).toBeCloseTo(139.71, 6);
  expect(extended?.[0]?.at(-1)?.lng).toBeCloseTo(139.72, 6);
  expect(elsewhere).toHaveLength(1);
  expect(elsewhere?.[0]?.at(-1)?.lng).toBeCloseTo(139.81, 6);
});

test("同じ区間でも、直前と違う種類の線は省かずに引き直す", () => {
  const line = [139.7, 139.71].map((lng) => ({ lat: 35, lng }));
  const runs = thinSequence(
    [line, line, line, line],
    ["bus", "train", "bus", "bus"],
    lineCellSize(15, 35),
  );
  expect(runs.map((item) => item.length)).toStrictEqual([1, 1, 1, 0]);
});
