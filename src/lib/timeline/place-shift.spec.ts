import { expect, test } from "vite-plus/test";

import { haversineMeters } from "#/lib/geo";
import { buildPlaceShifts, shiftPoint, shiftRoute } from "#/lib/timeline/place-shift";
import { buildRoute } from "#/lib/timeline/route";

import type { Activity, Visit } from "#/lib/timeline/types";

const HOUR_MS = 3_600_000;
const office = { lat: 35.66, lng: 139.7 };

const visit = (location: Visit["location"], hours: number, day = 0): Visit => ({
  end: day * 24 * HOUR_MS + hours * HOUR_MS,
  kind: "visit",
  location,
  semanticType: "OTHER",
  start: day * 24 * HOUR_MS,
});

const nearOffice = (index: number) => ({ lat: office.lat + index * 0.0002, lng: office.lng });

test("1時間以上の滞在が5回以上ある場所だけを、300mから600mずらす", () => {
  const frequent = Array.from({ length: 5 }, (_, index) => visit(nearOffice(index), 2, index));
  const short = Array.from({ length: 8 }, (_, index) =>
    visit({ lat: 35.7, lng: 139.8 }, 0.5, index),
  );
  const rare = Array.from({ length: 4 }, (_, index) => visit({ lat: 35.8, lng: 139.6 }, 3, index));
  for (let index = 0; index < 30; index += 1) {
    const shifts = buildPlaceShifts([...frequent, ...short, ...rare]);
    expect(shifts).toHaveLength(1);
    const [shift] = shifts;
    expect(haversineMeters(office, shift!.center)).toBeLessThan(100);
    const meters = Math.hypot(shift!.eastMeters, shift!.northMeters);
    expect(meters).toBeGreaterThanOrEqual(300);
    expect(meters).toBeLessThanOrEqual(600);
  }
});

test("場所の中心はずらす量だけ動き、1.5km以上離れた点は動かない", () => {
  const shifts = [{ center: office, eastMeters: 400, northMeters: 0 }];
  expect(haversineMeters(office, shiftPoint(office, shifts))).toBeCloseTo(400, -1);
  const halfway = { lat: office.lat + 750 / 111_320, lng: office.lng };
  expect(haversineMeters(halfway, shiftPoint(halfway, shifts))).toBeCloseTo(200, -1);
  const far = { lat: office.lat + 1600 / 111_320, lng: office.lng };
  expect(shiftPoint(far, shifts)).toBe(far);
});

test("経路は場所の近くを通る区間だけ作り直す", () => {
  const trip = (from: Activity["from"], to: Activity["to"], start: number): Activity => ({
    activityType: "IN_TRAIN",
    distanceMeters: 1000,
    end: start + 600_000,
    from,
    kind: "activity",
    path: [],
    start,
    to,
  });
  const route = buildRoute([
    trip({ lat: 35.7, lng: 139.7 }, office, 0),
    trip({ lat: 36.5, lng: 139.7 }, { lat: 36.6, lng: 139.7 }, HOUR_MS),
  ]);
  const shifted = shiftRoute(route, [{ center: office, eastMeters: 0, northMeters: 500 }]);
  expect(haversineMeters(office, shifted.segments[0]!.points.at(-1)!)).toBeCloseTo(500, -1);
  expect(shifted.segments[0]!.points[0]).toBe(route.segments[0]!.points[0]);
  expect(shifted.segments.at(-1)).toBe(route.segments.at(-1));
  expect(shiftRoute(route, [])).toBe(route);
});
