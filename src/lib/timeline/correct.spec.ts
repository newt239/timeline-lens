import { expect, test } from "vite-plus/test";

import { haversineMeters } from "#/lib/geo";
import { correctEntries } from "#/lib/timeline/correct";

import type { LatLng } from "#/lib/geo";
import type { Activity, TimelineEntry, TrackPath, Visit } from "#/lib/timeline/types";

const MINUTE = 60_000;

const SHINJUKU = { lat: 35.6905, lng: 139.7004 };
const TOKYO = { lat: 35.6812, lng: 139.7671 };
const OMIYA = { lat: 35.9064, lng: 139.6239 };
const SHIN_OSAKA = { lat: 34.7334, lng: 135.5001 };

const between = (from: LatLng, to: LatLng, ratio: number) => ({
  lat: from.lat + (to.lat - from.lat) * ratio,
  lng: from.lng + (to.lng - from.lng) * ratio,
});

const visit = (start: number, end: number, location: LatLng): Visit => ({
  end,
  kind: "visit",
  location,
  semanticType: "OTHER",
  start,
});

const activity = (
  start: number,
  end: number,
  from: LatLng,
  to: LatLng,
  activityType: string,
  distanceMeters = haversineMeters(from, to) * 1.2,
): Activity => ({
  activityType,
  distanceMeters,
  end,
  from,
  kind: "activity",
  path: [],
  start,
  to,
});

const path = (fixes: [number, LatLng][]): TrackPath => ({
  end: fixes.at(-1)?.[0] ?? 0,
  kind: "path",
  points: fixes.map(([, point]) => point),
  start: fixes[0]?.[0] ?? 0,
  times: fixes.map(([time]) => time),
});

const pathsOf = (entries: TimelineEntry[]) => entries.filter((entry) => entry.kind === "path");

const activitiesOf = (entries: TimelineEntry[]) =>
  entries.filter((entry) => entry.kind === "activity");

test("地下鉄に乗っている間に遠くへ飛んだ点を取り除き、距離を直す", () => {
  const corrected = correctEntries([
    visit(0, 10 * MINUTE, SHINJUKU),
    activity(10 * MINUTE, 30 * MINUTE, SHINJUKU, TOKYO, "IN_SUBWAY", 48_000),
    path([
      [12 * MINUTE, between(SHINJUKU, TOKYO, 0.1)],
      [16 * MINUTE, OMIYA],
      [18 * MINUTE, between(OMIYA, TOKYO, 0.1)],
      [22 * MINUTE, between(SHINJUKU, TOKYO, 0.6)],
      [28 * MINUTE, between(SHINJUKU, TOKYO, 0.95)],
    ]),
    visit(30 * MINUTE, 60 * MINUTE, TOKYO),
  ]);

  const [track] = pathsOf(corrected);
  expect(track?.times).toStrictEqual([12 * MINUTE, 22 * MINUTE, 28 * MINUTE]);
  const [ride] = activitiesOf(corrected);
  expect(ride?.distanceMeters).toBeLessThan(8000);
  expect(ride?.distanceMeters).toBeGreaterThan(haversineMeters(SHINJUKU, TOKYO) - 1);
});

test("地下鉄が電車と判定されていても、遅い移動なら遠くへ寄り道した点を取り除く", () => {
  const corrected = correctEntries([
    visit(0, 10 * MINUTE, SHINJUKU),
    activity(10 * MINUTE, 50 * MINUTE, SHINJUKU, TOKYO, "IN_TRAIN"),
    path([
      [15 * MINUTE, between(SHINJUKU, TOKYO, 0.1)],
      [25 * MINUTE, OMIYA],
      [35 * MINUTE, between(SHINJUKU, TOKYO, 0.7)],
      [45 * MINUTE, between(SHINJUKU, TOKYO, 0.9)],
    ]),
    visit(50 * MINUTE, 60 * MINUTE, TOKYO),
  ]);

  expect(pathsOf(corrected)[0]?.times).toStrictEqual([15 * MINUTE, 35 * MINUTE, 45 * MINUTE]);
});

test("新幹線のように速い電車の移動はそのまま残す", () => {
  const entries: TimelineEntry[] = [
    visit(0, 10 * MINUTE, TOKYO),
    activity(10 * MINUTE, 160 * MINUTE, TOKYO, SHIN_OSAKA, "IN_TRAIN", 552_000),
    path(
      [0.2, 0.4, 0.6, 0.8].map((ratio) => [
        (10 + 150 * ratio) * MINUTE,
        between(TOKYO, SHIN_OSAKA, ratio),
      ]),
    ),
    visit(160 * MINUTE, 200 * MINUTE, SHIN_OSAKA),
  ];

  const corrected = correctEntries(entries);

  expect(pathsOf(corrected)[0]?.points).toHaveLength(4);
  expect(activitiesOf(corrected)[0]?.distanceMeters).toBe(552_000);
});

test("同じ場所に戻る徒歩の周回は取り除かない", () => {
  const loop = [0.25, 0.5, 0.75].map((ratio): [number, LatLng] => [
    (10 + 40 * ratio) * MINUTE,
    {
      lat: SHINJUKU.lat + 0.02 * Math.sin(Math.PI * 2 * ratio),
      lng: SHINJUKU.lng + 0.02 * (1 - Math.cos(Math.PI * 2 * ratio)),
    },
  ]);
  const corrected = correctEntries([
    visit(0, 10 * MINUTE, SHINJUKU),
    activity(10 * MINUTE, 50 * MINUTE, SHINJUKU, SHINJUKU, "WALKING", 6000),
    path(loop),
    visit(50 * MINUTE, 60 * MINUTE, SHINJUKU),
  ]);

  expect(pathsOf(corrected)[0]?.points).toHaveLength(3);
  expect(activitiesOf(corrected)[0]?.distanceMeters).toBe(6000);
});

test("前後の滞在からありえない位置にある移動の始点と終点を滞在の場所に寄せる", () => {
  const corrected = correctEntries([
    visit(0, 10 * MINUTE, SHINJUKU),
    activity(10 * MINUTE, 30 * MINUTE, OMIYA, TOKYO, "IN_SUBWAY"),
    visit(30 * MINUTE, 60 * MINUTE, TOKYO),
  ]);

  expect(activitiesOf(corrected)[0]?.from).toStrictEqual(SHINJUKU);
  expect(activitiesOf(corrected)[0]?.to).toStrictEqual(TOKYO);
});

test("滞在中に遠くへ飛んだ点を取り除く", () => {
  const corrected = correctEntries([
    visit(0, 60 * MINUTE, TOKYO),
    path([
      [10 * MINUTE, TOKYO],
      [20 * MINUTE, OMIYA],
      [30 * MINUTE, TOKYO],
    ]),
  ]);

  expect(pathsOf(corrected)[0]?.times).toStrictEqual([10 * MINUTE, 30 * MINUTE]);
});

test("車での移動中に一度だけ遠くへ飛んですぐ戻る点を取り除く", () => {
  const corrected = correctEntries([
    visit(0, 10 * MINUTE, SHINJUKU),
    activity(10 * MINUTE, 70 * MINUTE, SHINJUKU, TOKYO, "IN_PASSENGER_VEHICLE"),
    path([
      [20 * MINUTE, between(SHINJUKU, TOKYO, 0.2)],
      [30 * MINUTE, OMIYA],
      [40 * MINUTE, between(SHINJUKU, TOKYO, 0.5)],
      [60 * MINUTE, between(SHINJUKU, TOKYO, 0.8)],
    ]),
    visit(70 * MINUTE, 90 * MINUTE, TOKYO),
  ]);

  expect(pathsOf(corrected)[0]?.times).toStrictEqual([20 * MINUTE, 40 * MINUTE, 60 * MINUTE]);
});

test("滞在や移動の記録がない時間でも、遠くへ飛んですぐ戻る点を取り除く", () => {
  const corrected = correctEntries([
    path([
      [0, SHINJUKU],
      [10 * MINUTE, between(SHINJUKU, TOKYO, 0.3)],
      [20 * MINUTE, OMIYA],
      [30 * MINUTE, between(SHINJUKU, TOKYO, 0.6)],
      [40 * MINUTE, TOKYO],
    ]),
  ]);

  expect(pathsOf(corrected)[0]?.times).toStrictEqual([0, 10 * MINUTE, 30 * MINUTE, 40 * MINUTE]);
});

test("徒歩の距離が歩ける速さを大きく超えていれば、歩ける距離までに抑える", () => {
  const corrected = correctEntries([
    visit(0, 10 * MINUTE, SHINJUKU),
    activity(10 * MINUTE, 40 * MINUTE, SHINJUKU, between(SHINJUKU, TOKYO, 0.2), "WALKING", 15_000),
    visit(40 * MINUTE, 60 * MINUTE, between(SHINJUKU, TOKYO, 0.2)),
  ]);

  const [walk] = activitiesOf(corrected);
  expect(walk?.activityType).toBe("WALKING");
  expect(walk?.distanceMeters).toBeLessThanOrEqual(5000);
  expect(walk?.distanceMeters).toBeGreaterThan(3000);
});

test("徒歩では届かない速さの移動は乗り物として扱う", () => {
  const corrected = correctEntries([
    visit(0, 10 * MINUTE, SHINJUKU),
    activity(10 * MINUTE, 20 * MINUTE, SHINJUKU, TOKYO, "WALKING"),
    visit(20 * MINUTE, 60 * MINUTE, TOKYO),
  ]);

  expect(activitiesOf(corrected)[0]?.activityType).toBe("IN_VEHICLE");
});
