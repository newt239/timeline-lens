import { expect, test } from "vite-plus/test";

import { createAreaLocator } from "#/lib/area/locate";

const source = {
  arcs: [
    [10, 0, 0, 10],
    [10, 10, -10, 0, 0, -10, 10, 0],
    [10, 0, 10, 0, 0, 10, -10, 0],
  ],
  areas: [
    ["13101", "東京都", "千代田区", [[[0, 1]]]],
    ["13102", "東京都", "中央区", [[[2, -1]]]],
  ],
  scale: [0.01, 0.01],
  translate: [139, 35],
} satisfies Parameters<typeof createAreaLocator>[0];

test("緯度経度が入る市区町村を返す", () => {
  const locate = createAreaLocator(source);
  expect(locate({ lat: 35.05, lng: 139.05 })?.name).toBe("千代田区");
  expect(locate({ lat: 35.05, lng: 139.15 })?.name).toBe("中央区");
});

test("境界の少し外は近い市区町村に寄せ、遠ければ判定しない", () => {
  const locate = createAreaLocator(source);
  expect(locate({ lat: 34.995, lng: 139.05 })?.code).toBe("13101");
  expect(locate({ lat: 34.5, lng: 139.05 })).toBeUndefined();
});
