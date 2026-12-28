import { expect, test } from "vite-plus/test";

import { planTileLevels } from "#/features/replay/tile-levels";

const ease = (ratio: number) => ratio * ratio * (3 - 2 * ratio);

const zooms = [
  ...Array.from({ length: 30 }, () => 9.4),
  ...Array.from({ length: 59 }, (_, index) => 9.4 - 4.2 * ease((index + 1) / 60)),
  ...Array.from({ length: 30 }, () => 5.2),
];

test("倍率が一定の区間は整数の段階のタイルだけを使う", () => {
  const levels = planTileLevels(zooms, 0, 0);
  expect(new Set(levels.slice(0, 30))).toStrictEqual(new Set([9]));
  expect(new Set(levels.slice(-30))).toStrictEqual(new Set([5]));
});

test("倍率が変わる区間はタイルの段階を飛ばさずに連続して変える", () => {
  for (const bias of [0, 2]) {
    const levels = planTileLevels(zooms, 0, bias);
    const steps = levels.slice(1).map((level, index) => Math.abs(level - (levels[index] ?? 0)));
    expect(Math.max(...steps)).toBeLessThan(0.25);
  }
});

test("読み込むタイルを減らすときは倍率が変わる区間の途中だけ段階を下げる", () => {
  const plain = planTileLevels(zooms, 0, 0);
  const biased = planTileLevels(zooms, 0, 2);
  expect(biased[59]).toBeCloseTo((plain[59] ?? 0) - 2, 1);
  expect(biased[29]).toBe(plain[29]);
  expect(biased[89]).toBe(plain[89]);
});
