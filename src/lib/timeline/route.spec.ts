import { expect, test } from "vite-plus/test";

import { planCameraPath } from "#/lib/timeline/camera";
import { buildRoute, positionAt } from "#/lib/timeline/route";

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

test("前後の移動が大きいほどズームを引き、ズームの変化をなめらかにつなぐ", () => {
  const near = planCameraPath(
    buildRoute([activity(0, 60_000, [139, 139.002], "WALKING")]),
    30_000,
    600,
  )(30_000);
  const far = planCameraPath(
    buildRoute([activity(0, 60_000, [139, 139.2], "IN_TRAIN")]),
    30_000,
    600,
  )(30_000);
  expect(near?.zoom ?? 0).toBeGreaterThan(far?.zoom ?? 0);
  expect(far?.center.lng).toBeCloseTo(139.1, 3);

  const mixed = planCameraPath(
    buildRoute([
      activity(0, 60_000, [139, 139.001], "WALKING"),
      activity(60_000, 120_000, [139.001, 139.3], "IN_TRAIN"),
    ]),
    30_000,
    600,
  );
  const zooms = Array.from({ length: 301 }, (_, index) => mixed(index * 400)?.zoom ?? 0);
  const steps = zooms.slice(1).map((zoom, index) => Math.abs(zoom - (zooms[index] ?? 0)));
  const range = Math.max(...zooms) - Math.min(...zooms);
  expect(range).toBeGreaterThan(3);
  expect(Math.max(...steps)).toBeLessThan(range / 15);
});
