import { expect, test } from "vite-plus/test";

import { haversineMeters } from "#/lib/geo";
import { buildHomeZones, hideRouteZones } from "#/lib/timeline/home-zone";
import { buildRoute, drawnPoints, positionAt } from "#/lib/timeline/route";

import type { HomeZone } from "#/lib/timeline/home-zone";
import type { RouteSegment } from "#/lib/timeline/route";
import type { Activity, TrackPath, Visit } from "#/lib/timeline/types";

const home = { lat: 35.66, lng: 139.7 };

const visit = (location: Visit["location"], semanticType: Visit["semanticType"]): Visit => ({
  end: 3_600_000,
  kind: "visit",
  location,
  semanticType,
  start: 0,
});

const zone: HomeZone = { center: { lat: 35.7, lng: 139.8 }, radiusMeters: 30_000 };

const isOnEdge = (point: Visit["location"]) =>
  Math.abs(haversineMeters(point, zone.center) - zone.radiusMeters) < 200;

test("自宅を含む範囲を半径ごとに、中心を自宅からずらして作る", () => {
  const offsets = new Set<number>();
  for (let index = 0; index < 50; index += 1) {
    const zones = buildHomeZones([visit(home, "HOME")]);
    expect(zones.map(({ radiusMeters }) => radiusMeters)).toStrictEqual([3000, 5000, 10_000]);
    for (const { center, radiusMeters } of zones) {
      expect(haversineMeters(home, center)).toBeLessThanOrEqual(radiusMeters * 0.806);
    }
    offsets.add(Math.round(haversineMeters(home, zones[1]!.center)));
  }
  expect(offsets.size).toBeGreaterThan(40);
});

test("離れた自宅ごとに範囲を作り、自宅以外の滞在からは作らない", () => {
  const zones = buildHomeZones(
    [
      visit(home, "HOME"),
      visit({ lat: 35.67, lng: 139.71 }, "HOME"),
      visit({ lat: 34.7, lng: 135.5 }, "HOME"),
      visit({ lat: 43.06, lng: 141.35 }, "WORK"),
    ],
    () => 0,
  );
  expect(
    zones.filter(({ radiusMeters }) => radiusMeters === 5000).map(({ center }) => center),
  ).toStrictEqual([home, { lat: 34.7, lng: 135.5 }]);
  expect(zones).toHaveLength(6);
});

test("範囲内から出発する移動は、範囲内の時間を残したまま経路を出さない", () => {
  const trip: Activity = {
    activityType: "IN_TRAIN",
    distanceMeters: 400_000,
    end: 7_200_000,
    from: { lat: 35.7, lng: 139.8 },
    kind: "activity",
    path: [
      { lat: 35.4, lng: 139.4 },
      { lat: 35, lng: 137 },
    ],
    start: 0,
    to: { lat: 34.7, lng: 135.5 },
  };
  const route = buildRoute([trip]);
  const hidden = hideRouteZones(route, [zone]);

  expect(hidden.segments.map((segment) => segment.hiddenZone)).toStrictEqual([0, undefined]);
  const [inside, outside] = hidden.segments as [RouteSegment, RouteSegment];
  expect(inside.points.length).toBe(2);
  expect(inside.points[0]).toStrictEqual(inside.points[1]);
  expect(isOnEdge(inside.points[0]!)).toBe(true);
  expect(inside.clocks[0]).toBe(0);
  expect(inside.clocks[1]).toBeGreaterThan(0);
  expect(inside.distances[1]).toBeGreaterThan(29_000);
  expect(outside.points[0]).toStrictEqual(inside.points[1]);
  expect(outside.clocks[0]).toBe(inside.clocks[1]);
  expect(outside.points.at(-1)).toStrictEqual(trip.to);
  expect(hidden.segmentEnds.at(-1)).toBe(route.totalClock);
  expect(outside.distances.at(-1)).toBe(route.totalDistance);
  expect(drawnPoints(inside)).toStrictEqual([]);
  expect(drawnPoints(outside)).toBe(outside.points);

  const middle = positionAt(hidden, (inside.clocks[1] ?? 0) / 2);
  expect(middle?.segmentIndex).toBe(0);
  expect(middle?.time).toBeGreaterThan(0);
});

test("範囲を通り抜ける軌跡は、入った点と出た点の間を範囲内の区間にする", () => {
  const path: TrackPath = {
    end: 4000,
    kind: "path",
    points: [
      { lat: 35.7, lng: 139 },
      { lat: 35.7, lng: 139.7 },
      { lat: 35.7, lng: 139.9 },
      { lat: 35.7, lng: 140.6 },
      { lat: 35.7, lng: 141 },
    ],
    start: 0,
    times: [0, 1000, 2000, 3000, 4000],
  };
  const { segments } = hideRouteZones(buildRoute([path]), [zone]);
  expect(segments.map((segment) => [segment.hiddenZone, segment.points.length])).toStrictEqual([
    [undefined, 2],
    [0, 2],
    [undefined, 3],
  ]);
  const [before, inside, after] = segments as [RouteSegment, RouteSegment, RouteSegment];
  expect(inside.points.every(isOnEdge)).toBe(true);
  expect(inside.points[0]).toStrictEqual(before.points[1]);
  expect(inside.points[1]).toStrictEqual(after.points[0]);
  expect(inside.times[0]).toBeLessThan(1000);
  expect(inside.times[1]).toBeGreaterThan(2000);
  expect(after.times.slice(1)).toStrictEqual([3000, 4000]);
});

test("範囲の中だけの移動は範囲の中心に置き、範囲にかからない経路はそのまま返す", () => {
  const walk = (from: Visit["location"], to: Visit["location"]): Activity => ({
    activityType: "WALKING",
    distanceMeters: 1000,
    end: 1000,
    from,
    kind: "activity",
    path: [],
    start: 0,
    to,
  });
  const near = hideRouteZones(buildRoute([walk(home, { lat: 35.67, lng: 139.71 })]), [zone]);
  expect(near.segments.map((segment) => segment.hiddenZone)).toStrictEqual([0]);
  expect(near.segments[0]?.points).toStrictEqual([zone.center, zone.center]);

  const far = buildRoute([walk({ lat: 34.7, lng: 135.5 }, { lat: 34.71, lng: 135.5 })]);
  expect(hideRouteZones(far, [zone]).segments).toStrictEqual(far.segments);
  expect(hideRouteZones(far, [])).toBe(far);
});
