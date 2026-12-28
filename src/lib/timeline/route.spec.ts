import { expect, test } from "vite-plus/test";

import { haversineMeters } from "#/lib/geo";
import { planCameraPath } from "#/lib/timeline/camera";
import { buildGaps, buildRoute, planPlayback, positionAt, progressAt } from "#/lib/timeline/route";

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
  const near = planCameraPath(nearRoute, planPlayback(nearRoute), square(600))(0.5);
  const far = planCameraPath(farRoute, planPlayback(farRoute), {
    ...square(600),
    isSteady: false,
  })(0.5);
  expect(near?.zoom ?? 0).toBeGreaterThan(far?.zoom ?? 0);
  expect(far?.center.lng).toBeCloseTo(140, 3);

  const mixedRoute = buildRoute([
    activity(0, 60_000, [139, 139.001], "WALKING"),
    activity(60_000, 120_000, [139.001, 139.3], "IN_TRAIN"),
  ]);
  const mixed = planCameraPath(mixedRoute, planPlayback(mixedRoute), {
    ...square(600),
    isSteady: false,
  });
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

test("期間の長さにかかわらず、同じ移動は同じ速さで再生する", () => {
  const DAY = 86_400_000;
  const HOUR = 3_600_000;
  const daily = (days: number) =>
    planPlayback(
      buildRoute(
        Array.from({ length: days }, (_, day) =>
          activity(day * DAY, day * DAY + 2 * HOUR, [139, 143], "IN_TRAIN"),
        ),
      ),
    ).durationMs;
  const single = daily(1);
  expect(single).toBeGreaterThan(3000);
  expect(single).toBeLessThan(5000);
  expect(daily(31)).toBeCloseTo(single * 31, 3);
  expect(daily(1550)).toBeCloseTo(single * 1550, 1);
});

test("区間の途中で位置の記録が長く途切れても、移動の速さを変えない", () => {
  const HOUR = 3_600_000;
  const MINUTE = 60_000;
  const commute = (gap: number) => {
    const route = buildRoute([
      activity(0, gap + 20 * MINUTE, [139, 143], "IN_TRAIN"),
      {
        end: gap + 10 * MINUTE,
        kind: "path",
        points: [
          { lat: 35, lng: 141 },
          { lat: 35, lng: 141.2 },
        ],
        start: 10 * MINUTE,
        times: [10 * MINUTE, gap + 10 * MINUTE],
      },
    ]);
    return planPlayback(route);
  };
  const short = commute(10 * MINUTE);
  const long = commute(9 * HOUR);
  expect(long.durationMs).toBeCloseTo(short.durationMs, 3);
  expect(long.pace(1)).toBe(9 * HOUR + 20 * MINUTE);
});

test("移動が少ない期間でも3秒はかけて再生する", () => {
  const route = buildRoute([activity(0, 60_000, [139, 139.001], "WALKING")]);
  expect(planPlayback(route).durationMs).toBeCloseTo(3000, 3);
});

test("国内の距離の飛行機も3秒以内で再生する", () => {
  const HOUR = 3_600_000;
  const flightMs = (lng: number) =>
    planPlayback(buildRoute([activity(0, 2 * HOUR, [139.8, lng], "FLYING")])).durationMs;
  for (const lng of [134, 131, 120]) {
    expect(flightMs(lng)).toBeCloseTo(3000, 3);
  }
});

test("長距離の飛行機は3秒で再生し、前後の移動の速さは変えない", () => {
  const HOUR = 3_600_000;
  const train = activity(0, 2 * HOUR, [135, 139.2], "IN_TRAIN");
  const flight = activity(2 * HOUR, 14 * HOUR, [139.2, 10], "FLYING");
  expect(planPlayback(buildRoute([flight])).durationMs).toBeCloseTo(3000, 3);
  const trainMs = planPlayback(buildRoute([train])).durationMs;
  const { durationMs, segmentStarts } = planPlayback(buildRoute([train, flight]));
  expect(durationMs).toBeCloseTo(trainMs + 3000, 3);
  expect((segmentStarts[1] ?? 0) * durationMs).toBeCloseTo(trainMs, 3);
});

test("距離の短い飛行機ほど短い時間で再生し、長距離の半分より短くはしない", () => {
  const HOUR = 3_600_000;
  const train = activity(0, 2 * HOUR, [135, 139.2], "IN_TRAIN");
  const trainMs = planPlayback(buildRoute([train])).durationMs;
  const flightMs = (lng: number, speed = 1) =>
    planPlayback(buildRoute([train, activity(2 * HOUR, 4 * HOUR, [139.2, lng], "FLYING")]), speed)
      .durationMs -
    trainMs / speed;
  expect(flightMs(137)).toBeCloseTo(1500, 3);
  expect(flightMs(137, 4)).toBeCloseTo(1250, 3);
  expect(flightMs(130)).toBeGreaterThan(1500);
  expect(flightMs(130)).toBeLessThan(3000);
  expect(flightMs(100)).toBeCloseTo(3000, 3);
});

test("再生速度を上げると地上の倍率を引き、飛行機の移動には2.5秒以上かける", () => {
  const HOUR = 3_600_000;
  const route = buildRoute([
    activity(0, 2 * HOUR, [135, 139.2], "IN_TRAIN"),
    activity(2 * HOUR, 14 * HOUR, [139.2, 10], "FLYING"),
  ]);
  const normal = planPlayback(route);
  const fast = planPlayback(route, 4);
  const trainMs = (normal.segmentStarts[1] ?? 0) * normal.durationMs;
  expect((fast.segmentStarts[1] ?? 0) * fast.durationMs).toBeCloseTo(trainMs / 4, 3);
  expect(fast.durationMs).toBeCloseTo(trainMs / 4 + 2500, 3);
  expect(planPlayback(route, 0.5).durationMs).toBeCloseTo((trainMs + 3000) * 2, 3);
  expect(planCameraPath(route, fast, square(600))(0)?.zoom).toBe(
    (planCameraPath(route, normal, square(600))(0)?.zoom ?? 0) - 2,
  );
});

test("再生速度を変えても同じ時刻の再生位置を求められる", () => {
  const HOUR = 3_600_000;
  const route = buildRoute([
    activity(0, 2 * HOUR, [135, 139.2], "IN_TRAIN"),
    activity(2 * HOUR, 14 * HOUR, [139.2, 10], "FLYING"),
  ]);
  const clock = planPlayback(route).pace(0.3);
  const fast = planPlayback(route, 4);
  expect(fast.pace(progressAt(fast.pace, clock))).toBeCloseTo(clock, 0);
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
  const camera = planCameraPath(route, playback, square(600));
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
  const camera = planCameraPath(route, planPlayback(route, 4), square(2000));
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
  const camera = planCameraPath(route, playback, square(600));
  const zooms = Array.from({ length: 3001 }, (_, index) => camera(index / 3000)?.zoom ?? 0);
  const lowest = Math.min(...zooms);
  const cruising = zooms.slice(zooms.indexOf(lowest), zooms.lastIndexOf(lowest) + 1);
  expect(new Set(cruising)).toStrictEqual(new Set([lowest]));
  expect((cruising.length / 3000) * durationMs).toBeGreaterThan(3500);
});

const HOUR_MS = 3_600_000;

test("遠く離れた2点の間は大圏航路に沿った点で埋める", () => {
  const tokyo = { lat: 35.55, lng: 139.78 };
  const london = { lat: 51.47, lng: -0.45 };
  const flight = {
    activityType: "FLYING",
    distanceMeters: 0,
    end: 12 * HOUR_MS,
    from: tokyo,
    kind: "activity",
    path: [],
    start: 0,
    to: london,
  } satisfies TimelineEntry;
  const segment = buildRoute([flight]).segments[0];

  expect(segment?.points.length).toBeGreaterThan(50);
  expect(Math.max(...(segment?.points.map(({ lat }) => lat) ?? []))).toBeGreaterThan(65);
  expect(segment?.distances.at(-1)).toBeCloseTo(haversineMeters(tokyo, london), -3);
  expect(segment?.times).toStrictEqual(segment?.times.toSorted((a, b) => a - b));
  expect(segment?.times.at(-1)).toBe(12 * HOUR_MS);
});

test("180度の経線をまたぐ2点の間には点を足さない", () => {
  const route = buildRoute([activity(0, 10 * HOUR_MS, [139.78, -118.4], "FLYING")]);

  expect(route.segments[0]?.points).toHaveLength(2);
});

test("移動の間の途切れは、その時間で届く距離なら記録なしの区間としてつなぐ", () => {
  const entries = [
    activity(0, HOUR_MS, [139, 139.1], "IN_TRAIN"),
    activity(2 * HOUR_MS, 3 * HOUR_MS, [140.1, 140.2], "IN_TRAIN"),
  ];
  const route = buildRoute(entries);

  expect(route.segments.map((segment) => segment.activityType)).toStrictEqual([
    "IN_TRAIN",
    "GAP",
    "IN_TRAIN",
  ]);
  const gap = route.segments[1];
  expect(gap?.points[0]).toStrictEqual({ lat: 35, lng: 139.1 });
  expect(gap?.points.at(-1)).toStrictEqual({ lat: 35, lng: 140.1 });
  expect(gap?.times[0]).toBe(HOUR_MS);
  expect(gap?.times.at(-1)).toBe(2 * HOUR_MS);
  expect(buildGaps(entries)).toHaveLength(1);
});

test("近すぎる途切れ、速すぎる途切れ、長く空いた途切れはつながない", () => {
  const gapsOf = (idleMs: number, lng: number, activityType: string) =>
    buildGaps([
      activity(0, HOUR_MS, [139, 139.1], activityType),
      activity(HOUR_MS + idleMs, 2 * HOUR_MS + idleMs, [lng, lng + 0.1], activityType),
    ]);

  expect(gapsOf(HOUR_MS, 139.102, "IN_TRAIN")).toHaveLength(0);
  expect(gapsOf(HOUR_MS, 140.1, "WALKING")).toHaveLength(0);
  expect(gapsOf(13 * HOUR_MS, 140.1, "IN_TRAIN")).toHaveLength(0);
  expect(gapsOf(13 * HOUR_MS, 140.1, "FLYING")).toHaveLength(1);
});
