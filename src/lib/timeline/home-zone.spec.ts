import { expect, test } from "vite-plus/test";

import { haversineMeters } from "#/lib/geo";
import { buildHomeZones, hideHomeZones, isInHomeZones } from "#/lib/timeline/home-zone";
import { buildRoute } from "#/lib/timeline/route";

import type { HomeZone } from "#/lib/timeline/home-zone";
import type { Activity, TimelineEntry, TrackPath, Visit } from "#/lib/timeline/types";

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

test("自宅を含む半径5kmの範囲を、中心を自宅からずらして作る", () => {
  const offsets = new Set<number>();
  for (let index = 0; index < 50; index += 1) {
    const [created, ...rest] = buildHomeZones([visit(home, "HOME")]);
    expect(rest).toStrictEqual([]);
    expect(created?.radiusMeters).toBe(5000);
    const offset = haversineMeters(home, created!.center);
    expect(offset).toBeLessThanOrEqual(2520);
    offsets.add(Math.round(offset));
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
  expect(zones.length).toBe(2);
  expect(isInHomeZones({ lat: 34.7, lng: 135.5 }, zones)).toBe(true);
  expect(isInHomeZones({ lat: 43.06, lng: 141.35 }, zones)).toBe(false);
});

test("範囲内の滞在を除き、範囲をまたぐ移動は境界で切る", () => {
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
  const entries: TimelineEntry[] = [
    visit(home, "HOME"),
    visit({ lat: 35.75, lng: 139.85 }, "OTHER"),
    trip,
    visit(trip.to, "OTHER"),
  ];

  const shown = hideHomeZones(entries, [zone]);
  expect(shown.map((entry) => entry.kind)).toStrictEqual(["activity", "visit"]);
  const [clipped] = shown as [Activity];
  expect(isOnEdge(clipped.from)).toBe(true);
  expect(clipped.to).toStrictEqual(trip.to);
  expect(clipped.path).toStrictEqual(trip.path);
  expect(clipped.start).toBeGreaterThan(trip.start);
  expect(clipped.distanceMeters).toBeLessThan(trip.distanceMeters);
  expect(clipped.distanceMeters).toBeGreaterThan(trip.distanceMeters * 0.8);

  for (const segment of buildRoute(shown).segments) {
    for (const point of segment.points) {
      expect(haversineMeters(point, zone.center)).toBeGreaterThan(zone.radiusMeters - 200);
    }
  }
});

test("範囲を通り抜ける軌跡は範囲の外側だけを残して分割する", () => {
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
  const pieces = hideHomeZones([path], [zone]) as TrackPath[];
  expect(pieces.map((piece) => piece.points.length)).toStrictEqual([2, 3]);
  expect(pieces[0]?.points[0]).toStrictEqual(path.points[0]);
  expect(isOnEdge(pieces[0]!.points[1]!)).toBe(true);
  expect(isOnEdge(pieces[1]!.points[0]!)).toBe(true);
  expect(pieces[0]?.end).toBeLessThan(1000);
  expect(pieces[1]?.start).toBeGreaterThan(2000);
  expect(pieces[1]?.times.slice(1)).toStrictEqual([3000, 4000]);
});

test("範囲にかからない記録と、範囲がないときの記録はそのまま返す", () => {
  const far: TimelineEntry[] = [
    visit({ lat: 34.7, lng: 135.5 }, "OTHER"),
    {
      activityType: "WALKING",
      distanceMeters: 1000,
      end: 1000,
      from: { lat: 34.7, lng: 135.5 },
      kind: "activity",
      path: [],
      start: 0,
      to: { lat: 34.71, lng: 135.5 },
    },
  ];
  const shown = hideHomeZones(far, [zone]);
  expect(shown[0]).toBe(far[0]);
  expect(shown[1]).toBe(far[1]);
  expect(hideHomeZones(far, [])).toBe(far);
});
