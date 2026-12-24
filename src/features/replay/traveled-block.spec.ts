import { expect, test } from "vite-plus/test";

import { groupRunsInOrder } from "#/features/replay/traveled-block";

const run = (lng: number) => [
  { lat: 35, lng },
  { lat: 35, lng: lng + 0.1 },
];

test("同じ色が続くところだけをまとめ、移動した順番を保つ", () => {
  const groups = groupRunsInOrder(
    [[run(1)], [run(2)], [], [run(3)], [run(4)]],
    ["orange", "blue", "orange", "blue", "orange"],
    0,
    5,
  );
  expect(groups.map(({ color, positions }) => [color, positions.length])).toStrictEqual([
    ["orange", 1],
    ["blue", 2],
    ["orange", 1],
  ]);
});
