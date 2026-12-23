import { expect, test } from "vite-plus/test";

import { planCameraPath } from "#/lib/timeline/camera";
import { buildRoute, planPlayback, positionAt } from "#/lib/timeline/route";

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
  const near = planCameraPath(nearRoute, planPlayback(nearRoute).pace, 30_000, 600)(30_000);
  const far = planCameraPath(farRoute, planPlayback(farRoute).pace, 30_000, 600)(30_000);
  expect(near?.zoom ?? 0).toBeGreaterThan(far?.zoom ?? 0);
  expect(far?.center.lng).toBeCloseTo(140, 3);

  const mixedRoute = buildRoute([
    activity(0, 60_000, [139, 139.001], "WALKING"),
    activity(60_000, 120_000, [139.001, 139.3], "IN_TRAIN"),
  ]);
  const mixed = planCameraPath(mixedRoute, planPlayback(mixedRoute).pace, 30_000, 600);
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
  const { pace } = planPlayback(route);
  const clocks = Array.from({ length: 101 }, (_, index) => pace(index / 100));
  expect(clocks[0]).toBe(0);
  expect(clocks.at(-1)).toBe(120_000);
  expect(clocks.every((clock, index) => index === 0 || clock >= (clocks[index - 1] ?? 0))).toBe(
    true,
  );
  expect(pace(0.2)).toBeGreaterThan(60_000);
  expect(pace(0.6)).toBeLessThan(100_000);
});

test("再生時間は1ヶ月までは1分で、範囲が長いほど長くする", () => {
  const DAY = 86_400_000;
  const span = (days: number) =>
    buildRoute([
      activity(0, 1000, [139, 139.1], "WALKING"),
      activity(days * DAY, days * DAY + 1000, [139.1, 139.2], "WALKING"),
    ]);

  expect(planPlayback(span(1)).durationMs).toBe(60_000);
  expect(planPlayback(span(30)).durationMs).toBe(60_000);
  const year = planPlayback(span(365)).durationMs;
  const sevenYears = planPlayback(span(365 * 7)).durationMs;
  expect(year).toBeGreaterThan(60_000);
  expect(sevenYears).toBeGreaterThan(year * 2);
});

test("長距離の飛行機は5秒以内で再生し、地上の移動があっても全体を短くする", () => {
  const HOUR = 3_600_000;
  const flight = activity(2 * HOUR, 14 * HOUR, [139.2, 10], "FLYING");
  const flightOnly = planPlayback(buildRoute([flight]));
  expect(flightOnly.durationMs).toBeCloseTo(5000, 3);

  const route = buildRoute([
    activity(0, HOUR, [139, 139.2], "IN_TRAIN"),
    flight,
    activity(15 * HOUR, 16 * HOUR, [10, 10.2], "IN_TRAIN"),
  ]);
  const { durationMs, pace } = planPlayback(route);
  expect(durationMs).toBeCloseTo(30_000, 3);
  const steps = 3000;
  const flying = Array.from(
    { length: steps },
    (_, index) => positionAt(route, pace(index / steps))?.activityType,
  ).filter((type) => type === "FLYING").length;
  expect((flying / steps) * durationMs).toBeCloseTo(5000, -2);
});

test("国内の距離の飛行機では再生時間を変えない", () => {
  const route = buildRoute([
    activity(0, 1000, [139, 139.2], "IN_TRAIN"),
    activity(2000, 8000, [139.2, 130], "FLYING"),
  ]);
  expect(planPlayback(route).durationMs).toBeCloseTo(60_000, 3);
});

test("飛行機の区間だけ経路全体が入る倍率まで引き、前後の倍率はそろえる", () => {
  const route = buildRoute([
    activity(0, 60_000, [139, 139.2], "IN_TRAIN"),
    activity(60_000, 120_000, [139.2, 130], "FLYING"),
    activity(120_000, 180_000, [130, 130.2], "IN_TRAIN"),
  ]);
  const { durationMs, pace } = planPlayback(route);
  const camera = planCameraPath(route, pace, durationMs, 600);
  const flying = camera(90_000)?.zoom ?? 0;
  expect(256 * 2 ** flying * (9.2 / 360)).toBeLessThanOrEqual(600);
  expect(camera(30_000)?.zoom).toBeGreaterThan(flying);
  expect(camera(150_000)?.zoom).toBe(camera(30_000)?.zoom);
});
