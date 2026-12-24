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

const square = (size: number) => ({
  isSteady: true,
  viewport: { height: size, width: size },
  zoomOffset: 0,
});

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
  const near = planCameraPath(nearRoute, planPlayback(nearRoute), 30_000, square(600))(0.5);
  const far = planCameraPath(farRoute, planPlayback(farRoute), 30_000, square(600))(0.5);
  expect(near?.zoom ?? 0).toBeGreaterThan(far?.zoom ?? 0);
  expect(far?.center.lng).toBeCloseTo(140, 3);

  const mixedRoute = buildRoute([
    activity(0, 60_000, [139, 139.001], "WALKING"),
    activity(60_000, 120_000, [139.001, 139.3], "IN_TRAIN"),
  ]);
  const mixed = planCameraPath(mixedRoute, planPlayback(mixedRoute), 30_000, square(600));
  const zooms = Array.from({ length: 301 }, (_, index) => mixed(index / 300)?.zoom ?? 0);
  expect(new Set(zooms).size).toBe(1);
  expect(Number.isInteger(zooms[0])).toBe(true);
  expect(mixed(0.6)?.center.lng).toBeCloseTo(
    positionAt(mixedRoute, planPlayback(mixedRoute).pace(0.6))?.point.lng ?? 0,
    9,
  );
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

test("再生時間は1ヶ月までは1分で、それより長い期間は移動を記録した日数が多いほど延ばす", () => {
  const DAY = 86_400_000;
  const daily = (days: number) =>
    buildRoute(
      Array.from({ length: days }, (_, day) =>
        activity(day * DAY, day * DAY + 1000, [139, 139.1], "IN_TRAIN"),
      ),
    );
  expect(planPlayback(daily(1)).durationMs).toBeCloseTo(60_000, 3);
  expect(planPlayback(daily(31)).durationMs).toBeCloseTo(60_000, 3);
  const fiveMonths = planPlayback(daily(155)).durationMs;
  expect(fiveMonths).toBeGreaterThan(180_000);
  expect(fiveMonths).toBeLessThan(200_000);
  expect(planPlayback(daily(1550)).durationMs).toBeGreaterThan(fiveMonths * 5);
});

test("長い期間でも飛行機の時間は延ばさず、地上の移動だけを延ばす", () => {
  const DAY = 86_400_000;
  const days = 310;
  const route = buildRoute(
    Array.from({ length: days }, (_, day) =>
      day === 100
        ? activity(day * DAY, day * DAY + 40_000_000, [139, 10], "FLYING")
        : activity(day * DAY, day * DAY + 3_600_000, [139, 139.1], "IN_TRAIN"),
    ),
  );
  const { durationMs, segmentStarts } = planPlayback(route);
  expect(((segmentStarts[101] ?? 0) - (segmentStarts[100] ?? 0)) * durationMs).toBeCloseTo(3000, 3);
  expect(durationMs).toBeGreaterThan(280_000);
});

test("長距離の飛行機は3秒以内で再生し、地上の移動があっても全体を短くする", () => {
  const HOUR = 3_600_000;
  const flight = activity(2 * HOUR, 14 * HOUR, [139.2, 10], "FLYING");
  const flightOnly = planPlayback(buildRoute([flight]));
  expect(flightOnly.durationMs).toBeCloseTo(3000, 3);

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
  expect((flying / steps) * durationMs).toBeCloseTo(3000, -2);
});

test("国内の距離の飛行機では再生時間を変えない", () => {
  const route = buildRoute([
    activity(0, 1000, [139, 139.2], "IN_TRAIN"),
    activity(2000, 8000, [139.2, 130], "FLYING"),
  ]);
  expect(planPlayback(route).durationMs).toBeCloseTo(60_000, 3);
});

const flightCamera = (lng: number) => {
  const HOUR = 3_600_000;
  const route = buildRoute([
    activity(0, HOUR, [139, 139.2], "IN_TRAIN"),
    activity(HOUR, 3 * HOUR, [139.2, lng], "FLYING"),
    activity(3 * HOUR, 4 * HOUR, [lng, lng + 0.2], "IN_TRAIN"),
  ]);
  const playback = planPlayback(route);
  const { durationMs, pace } = playback;
  const camera = planCameraPath(route, playback, durationMs, square(600));
  const frames = Array.from({ length: Math.round(durationMs / 10) + 1 }, (_, index) => {
    const progress = Math.min(1, (index * 10) / durationMs);
    return {
      type: positionAt(route, pace(progress))?.activityType,
      zoom: camera(progress)?.zoom ?? 0,
    };
  });
  return { flying: Math.min(...frames.map(({ zoom }) => zoom)), frames };
};

test("飛行機の移動距離が長いほど倍率を引く", () => {
  const levels = [130, 90, 10].map((lng) => Math.round(flightCamera(lng).flying));
  expect(levels).toStrictEqual([6, 5, 4]);
});

test("飛行機の移動が始まってから1秒かけて倍率を引き、着陸までの1秒で戻し終える", () => {
  const { frames, flying } = flightCamera(10);
  const zooms = frames.map(({ zoom }) => zoom);
  const ground = Math.max(...zooms);
  const steps = zooms.slice(1).map((zoom, index) => Math.abs(zoom - (zooms[index] ?? 0)));
  expect(Math.max(...steps)).toBeLessThan((ground - flying) * 0.02);

  const takeoff = frames.findIndex(({ type }) => type === "FLYING");
  const landing = frames.findLastIndex(({ type }) => type === "FLYING") + 1;
  expect(new Set(zooms.slice(0, takeoff))).toStrictEqual(new Set([ground]));
  expect(zooms[takeoff + 50]).toBeLessThan(ground);
  expect(zooms[takeoff + 50]).toBeGreaterThan(flying);
  expect(new Set(zooms.slice(takeoff + 102, landing - 102))).toStrictEqual(new Set([flying]));
  expect(zooms[landing - 50]).toBeGreaterThan(flying);
  expect(zooms[landing - 50]).toBeLessThan(ground);
  expect(new Set(zooms.slice(landing + 2))).toStrictEqual(new Set([ground]));
});

test("1秒に満たない飛行機でも倍率が飛ばない", () => {
  const DAY = 86_400_000;
  const route = buildRoute([
    activity(0, DAY, [100, 139], "IN_TRAIN"),
    activity(DAY, DAY + 1000, [139, 139.5], "FLYING"),
    activity(2 * DAY, 3 * DAY, [139.5, 100], "IN_TRAIN"),
  ]);
  const playback = planPlayback(route);
  const { durationMs } = playback;
  const camera = planCameraPath(route, playback, durationMs / 4, square(2000));
  const zooms = Array.from({ length: 10_001 }, (_, index) => camera(index / 10_000)?.zoom ?? 0);
  const steps = zooms.slice(1).map((zoom, index) => Math.abs(zoom - (zooms[index] ?? 0)));
  expect(Math.max(...steps)).toBeLessThan(0.1);
});

test("飛行機が続くときは間で地上の倍率に戻さない", () => {
  const HOUR = 3_600_000;
  const route = buildRoute([
    activity(0, HOUR, [139, 139.2], "IN_TRAIN"),
    activity(HOUR, 9 * HOUR, [139.2, 60], "FLYING"),
    activity(10 * HOUR, 18 * HOUR, [60, -20], "FLYING"),
    activity(19 * HOUR, 20 * HOUR, [-20, -20.2], "IN_TRAIN"),
  ]);
  const playback = planPlayback(route);
  const { durationMs } = playback;
  const camera = planCameraPath(route, playback, durationMs, square(600));
  const zooms = Array.from({ length: 3001 }, (_, index) => camera(index / 3000)?.zoom ?? 0);
  const lowest = Math.min(...zooms);
  const cruising = zooms.slice(zooms.indexOf(lowest), zooms.lastIndexOf(lowest) + 1);
  expect(new Set(cruising)).toStrictEqual(new Set([lowest]));
  expect((cruising.length / 3000) * durationMs).toBeGreaterThan(3500);
});
