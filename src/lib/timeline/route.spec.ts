import { expect, test } from "vite-plus/test";

import { planCameraPath } from "#/lib/timeline/camera";
import { buildRoute, planPace, positionAt, routeWindow } from "#/lib/timeline/route";

import type { TimelineEntry } from "#/lib/timeline/types";

const activity = (start: number, end: number, lngs: number[], activityType: string) =>
  ({
    activityType,
    distanceMeters: 0,
    end,
    from: { lat: 35, lng: lngs[0] ?? 0 },
    kind: "activity",
    path: lngs.slice(1, -1).map((lng) => ({ lat: 35, lng })),
    start,
    to: { lat: 35, lng: lngs.at(-1) ?? 0 },
  }) satisfies TimelineEntry;

test("移動を時刻順につなぎ、移動中の時間に沿って位置と距離を補間する", () => {
  const route = buildRoute([
    activity(10_000, 20_000, [139.2, 139.3], "IN_TRAIN"),
    activity(0, 1000, [139, 139.05, 139.1], "WALKING"),
    {
      end: 5000,
      kind: "visit",
      location: { lat: 35, lng: 139.1 },
      semanticType: "OTHER",
      start: 1000,
    },
  ]);

  expect(route.segments.map((segment) => segment.activityType)).toStrictEqual([
    "WALKING",
    "IN_TRAIN",
  ]);
  const walking = route.segments[0]?.distances.at(-1) ?? 0;
  expect(route.totalDistance).toBeCloseTo(walking * 2, 0);

  expect(route.totalClock).toBe(11_000);

  const middle = positionAt(route, 500);
  expect(middle?.activityType).toBe("WALKING");
  expect(middle?.point.lng).toBeCloseTo(139.05, 3);
  expect(middle?.time).toBeCloseTo(500, 0);
  expect(middle?.distance).toBeCloseTo(walking / 2, 0);

  const train = positionAt(route, 6000);
  expect(train?.activityType).toBe("IN_TRAIN");
  expect(train?.point.lng).toBeCloseTo(139.25, 3);
  expect(train?.time).toBeCloseTo(15_000, 0);
});

test("移動の区間は時刻の合う軌跡の点を通る", () => {
  const route = buildRoute([
    activity(0, 3000, [139, 139.2], "IN_PASSENGER_VEHICLE"),
    {
      end: 2000,
      kind: "path",
      points: [
        { lat: 35.05, lng: 139.05 },
        { lat: 35.05, lng: 139.15 },
      ],
      start: 1000,
      times: [1000, 2000],
    },
    {
      end: 9000,
      kind: "path",
      points: [
        { lat: 36, lng: 140 },
        { lat: 36, lng: 141 },
      ],
      start: 8000,
      times: [8000, 9000],
    },
  ]);
  expect(route.segments).toHaveLength(1);
  expect(route.segments[0]?.points).toHaveLength(4);
  expect(route.segments[0]?.times).toStrictEqual([0, 1000, 2000, 3000]);
  expect(positionAt(route, 1000)?.time).toBe(1000);
});

test("移動がないときは軌跡を使い、どちらもなければ空になる", () => {
  const route = buildRoute([
    {
      end: 2000,
      kind: "path",
      points: [
        { lat: 35, lng: 139 },
        { lat: 35.01, lng: 139 },
      ],
      start: 0,
      times: [0, 2000],
    },
  ]);
  expect(route.segments).toHaveLength(1);
  expect(positionAt(buildRoute([]), 0)).toBeUndefined();
});

test("移動が大きいルートほどズームを引き、再生中の倍率は一定に保ち、中心は現在地に合わせる", () => {
  const nearRoute = buildRoute([activity(0, 60_000, [139, 139.002], "WALKING")]);
  const farRoute = buildRoute([activity(0, 60_000, [139, 141], "IN_TRAIN")]);
  const near = planCameraPath(nearRoute, planPace(nearRoute), 30_000, 600)(30_000);
  const far = planCameraPath(farRoute, planPace(farRoute), 30_000, 600)(30_000);
  expect(near?.zoom ?? 0).toBeGreaterThan(far?.zoom ?? 0);
  expect(far?.center.lng).toBeCloseTo(140, 3);

  const mixedRoute = buildRoute([
    activity(0, 60_000, [139, 139.001], "WALKING"),
    activity(60_000, 120_000, [139.001, 139.3], "IN_TRAIN"),
  ]);
  const mixed = planCameraPath(mixedRoute, planPace(mixedRoute), 30_000, 600);
  const zooms = Array.from({ length: 301 }, (_, index) => mixed(index * 400)?.zoom ?? 0);
  expect(new Set(zooms).size).toBe(1);
  expect(Number.isInteger(zooms[0])).toBe(true);
  expect(mixed(70_000)?.center).toStrictEqual(positionAt(mixedRoute, 70_000)?.point);
});

test("移動距離の大きい区間ほど再生に時間をかけ、変化の小さい区間は早く進める", () => {
  const route = buildRoute([
    activity(0, 60_000, [139, 139.001], "WALKING"),
    activity(60_000, 120_000, [139.001, 139.3], "IN_TRAIN"),
  ]);
  const pace = planPace(route);
  const clocks = Array.from({ length: 101 }, (_, index) => pace(index / 100));
  expect(clocks[0]).toBe(0);
  expect(clocks.at(-1)).toBe(120_000);
  expect(clocks.every((clock, index) => index === 0 || clock >= (clocks[index - 1] ?? 0))).toBe(
    true,
  );
  expect(pace(0.2)).toBeGreaterThan(60_000);
  expect(pace(0.6)).toBeLessThan(100_000);
});

test("点の多い経路は再生位置の前後だけを表示の範囲にする", () => {
  const entries = Array.from({ length: 100 }, (_, index) =>
    activity(
      index * 10_000,
      index * 10_000 + 5000,
      Array.from({ length: 1000 }, (__, point) => 139 + point / 10_000),
      "WALKING",
    ),
  );
  const route = buildRoute(entries);

  const start = routeWindow(route, 0);
  expect(start.first).toBe(0);
  expect(start.last).toBeLessThan(10);

  const middle = routeWindow(route, 50);
  expect(middle.first).toBeLessThan(50);
  expect(middle.first).toBeGreaterThan(30);
  expect(middle.last).toBeGreaterThanOrEqual(50);
  expect(middle.last).toBeLessThan(60);

  const small = buildRoute(entries.slice(0, 3));
  expect(routeWindow(small, 1)).toStrictEqual({ first: 0, last: 2 });
});
