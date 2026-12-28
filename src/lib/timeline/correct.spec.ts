import { expect, test } from "vite-plus/test";

import areaSource from "#/lib/area/japan-areas.json";
import { createAreaLocator } from "#/lib/area/locate";
import { haversineMeters } from "#/lib/geo";
import { correctEntries } from "#/lib/timeline/correct";

import type { AreaSource } from "#/lib/area/locate";
import type { LatLng } from "#/lib/geo";
import type { Activity, TimelineEntry, TrackPath, Visit } from "#/lib/timeline/types";

const MINUTE = 60_000;

const SHINJUKU = { lat: 35.6905, lng: 139.7004 };
const TOKYO = { lat: 35.6812, lng: 139.7671 };
const OMIYA = { lat: 35.9064, lng: 139.6239 };
const SHIN_OSAKA = { lat: 34.7334, lng: 135.5001 };
const NAGOYA = { lat: 35.1692, lng: 136.8821 };
const SHINAGAWA = { lat: 35.6316, lng: 139.7404 };
const SHIN_YOKOHAMA = { lat: 35.5186, lng: 139.6304 };
const TSU = { lat: 34.7346, lng: 136.511 };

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

const IKEBUKURO = { lat: 35.7295, lng: 139.7109 };
const IIDABASHI = { lat: 35.7022, lng: 139.7453 };
const NERIMA = { lat: 35.7377, lng: 139.6544 };
const MITAKA = { lat: 35.7027, lng: 139.5607 };
const OFF_NORTH = { lat: 35.8284, lng: 139.7433 };

test("長い電車の移動中に、同じ場所へ何度も飛んだ点の固まりを取り除く", () => {
  const corrected = correctEntries([
    visit(0, 10 * MINUTE, IIDABASHI),
    activity(10 * MINUTE, 60 * MINUTE, IIDABASHI, MITAKA, "IN_TRAIN", 40_000),
    path([
      [22 * MINUTE, between(IIDABASHI, IKEBUKURO, 0.2)],
      [25 * MINUTE, OFF_NORTH],
      [26 * MINUTE, OFF_NORTH],
      [27 * MINUTE, OFF_NORTH],
      [28 * MINUTE, OFF_NORTH],
      [32 * MINUTE, between(IIDABASHI, IKEBUKURO, 0.5)],
      [38 * MINUTE, IKEBUKURO],
      [50 * MINUTE, between(IKEBUKURO, MITAKA, 0.5)],
      [58 * MINUTE, MITAKA],
    ]),
    visit(60 * MINUTE, 90 * MINUTE, MITAKA),
  ]);

  expect(pathsOf(corrected)[0]?.times).toStrictEqual([
    22 * MINUTE,
    32 * MINUTE,
    38 * MINUTE,
    50 * MINUTE,
    58 * MINUTE,
  ]);
  expect(activitiesOf(corrected)[0]?.distanceMeters).toBeLessThan(30_000);
});

test("到着駅を通り過ぎてすぐ戻ってくる点を取り除く", () => {
  const overshoot = { lat: 35.7483, lng: 139.7079 };
  const corrected = correctEntries([
    visit(0, 10 * MINUTE, IIDABASHI),
    activity(10 * MINUTE, 24 * MINUTE, IIDABASHI, IKEBUKURO, "IN_SUBWAY"),
    path([
      [12 * MINUTE, between(IIDABASHI, IKEBUKURO, 0.3)],
      [17 * MINUTE, between(IIDABASHI, IKEBUKURO, 0.6)],
      [23 * MINUTE, overshoot],
      [23.5 * MINUTE, overshoot],
      [24 * MINUTE, IKEBUKURO],
    ]),
    visit(24 * MINUTE, 40 * MINUTE, IKEBUKURO),
  ]);

  expect(pathsOf(corrected)[0]?.times).toStrictEqual([12 * MINUTE, 17 * MINUTE, 24 * MINUTE]);
});

test("間に別の移動がある滞在には、移動の始点と終点を寄せない", () => {
  const station = between(NERIMA, IKEBUKURO, 0.05);
  const entries: TimelineEntry[] = [
    visit(0, 10 * MINUTE, NERIMA),
    activity(10 * MINUTE, 25 * MINUTE, NERIMA, station, "WALKING", 1200),
    activity(25 * MINUTE, 31 * MINUTE, station, IKEBUKURO, "IN_TRAIN"),
    visit(31 * MINUTE, 60 * MINUTE, IKEBUKURO),
  ];

  const [walk] = activitiesOf(correctEntries(entries));

  expect(walk?.activityType).toBe("WALKING");
  expect(walk?.to).toStrictEqual(station);
});

const YOKOSUKA = { lat: 35.2834, lng: 139.6782 };
const OFF_SHIMA = { lat: 33.9, lng: 136.9 };
const OFF_SHIONOMISAKI = { lat: 33.2821, lng: 135.4319 };
const MOJI = { lat: 33.8754, lng: 130.9938 };
const HOUR = 60 * MINUTE;

const voyage = (extra: [number, LatLng][] = []) => {
  const fixes: [number, LatLng][] = [
    [HOUR + 5 * MINUTE, YOKOSUKA],
    [2 * HOUR, between(YOKOSUKA, OFF_SHIMA, 0.12)],
    [5 * HOUR, between(YOKOSUKA, OFF_SHIMA, 0.5)],
    [9 * HOUR, OFF_SHIMA],
    [9 * HOUR + 5 * MINUTE, between(OFF_SHIMA, OFF_SHIONOMISAKI, 0.02)],
    [12 * HOUR, OFF_SHIONOMISAKI],
    [22 * HOUR, MOJI],
    ...extra,
  ];
  return correctEntries([
    activity(30 * MINUTE, HOUR, YOKOSUKA, YOKOSUKA, "WALKING", 1800),
    activity(HOUR, 22 * HOUR, OFF_SHIONOMISAKI, MOJI, "IN_FERRY", 550_000),
    path(fixes.toSorted(([a], [b]) => a - b)),
  ]);
};

test("船の始点が航路の途中になっていれば、直前の移動の終点から始める", () => {
  const corrected = voyage();
  expect(activitiesOf(corrected)[1]?.from).toStrictEqual(YOKOSUKA);
  expect(pathsOf(corrected)[0]?.points).toHaveLength(7);
});

test("長い空白のあとに1点だけ航路から外れた点を取り除く", () => {
  const strayAt = 9 * HOUR - MINUTE;
  const corrected = voyage([[strayAt, { lat: 34.2, lng: 137 }]]);
  expect(pathsOf(corrected)[0]?.points).toHaveLength(7);
  expect(pathsOf(corrected)[0]?.times).not.toContain(strayAt);
});

test("地下鉄の終点と続く徒歩の始点が同じ遠くの点に飛んでいたら、前後の位置につなぎ直す", () => {
  const station = between(SHINJUKU, TOKYO, 0.95);
  const corrected = correctEntries([
    visit(0, 10 * MINUTE, SHINJUKU),
    activity(10 * MINUTE, 24 * MINUTE, SHINJUKU, OMIYA, "IN_SUBWAY", 25_000),
    activity(24 * MINUTE, 25 * MINUTE, OMIYA, TOKYO, "WALKING", 20_000),
    path([
      [10 * MINUTE, SHINJUKU],
      [20 * MINUTE, between(SHINJUKU, TOKYO, 0.7)],
      [23.5 * MINUTE, station],
      [25 * MINUTE, OMIYA],
      [26 * MINUTE, TOKYO],
    ]),
    visit(25 * MINUTE, 60 * MINUTE, TOKYO),
  ]);

  const [subway, walk] = activitiesOf(corrected);
  expect(subway?.to).toStrictEqual(station);
  expect(subway?.activityType).toBe("IN_SUBWAY");
  expect(subway?.distanceMeters).toBeLessThan(8000);
  expect(walk?.from).toStrictEqual(station);
  expect(walk?.activityType).toBe("WALKING");
  expect(walk?.distanceMeters).toBeLessThan(1000);
  expect(pathsOf(corrected)[0]?.points).not.toContainEqual(OMIYA);
  expect(pathsOf(corrected)[0]?.times).toContain(20 * MINUTE);
});

test("乗り継ぎの駅が前後の位置から届く範囲にあれば動かさない", () => {
  const entries = [
    visit(0, 10 * MINUTE, SHINJUKU),
    activity(10 * MINUTE, 40 * MINUTE, SHINJUKU, OMIYA, "IN_TRAIN"),
    activity(40 * MINUTE, 70 * MINUTE, OMIYA, TOKYO, "IN_TRAIN"),
    visit(70 * MINUTE, 90 * MINUTE, TOKYO),
  ];

  expect(activitiesOf(correctEntries(entries))).toStrictEqual(activitiesOf(entries));
});

const MIYANOURA = { lat: 30.4301, lng: 130.5689 };
const ANBO = { lat: 30.3178, lng: 130.658 };
const NISHINOOMOTE = { lat: 30.7253, lng: 130.9932 };

const locateOnIslands = createAreaLocator(areaSource as AreaSource);

test("海の上を20km以上進んだ車の移動をフェリーに直す", () => {
  const entries: TimelineEntry[] = [
    activity(0, 53 * MINUTE, ANBO, NISHINOOMOTE, "IN_PASSENGER_VEHICLE"),
    path([
      [15 * MINUTE, between(ANBO, NISHINOOMOTE, 0.3)],
      [30 * MINUTE, between(ANBO, NISHINOOMOTE, 0.6)],
    ]),
  ];
  expect(activitiesOf(correctEntries(entries, locateOnIslands))[0]?.activityType).toBe("IN_FERRY");
  expect(activitiesOf(correctEntries(entries))[0]?.activityType).toBe("IN_PASSENGER_VEHICLE");
});

test("陸の上を走った車の移動と、海上の記録がない移動は車のままにする", () => {
  const onLand = correctEntries(
    [
      activity(0, 31 * MINUTE, MIYANOURA, ANBO, "IN_PASSENGER_VEHICLE"),
      path([[15 * MINUTE, { lat: 30.3756, lng: 130.668 }]]),
    ],
    locateOnIslands,
  );
  const withoutFix = correctEntries(
    [activity(0, 53 * MINUTE, ANBO, NISHINOOMOTE, "IN_PASSENGER_VEHICLE")],
    locateOnIslands,
  );
  expect(activitiesOf(onLand)[0]?.activityType).toBe("IN_PASSENGER_VEHICLE");
  expect(activitiesOf(withoutFix)[0]?.activityType).toBe("IN_PASSENGER_VEHICLE");
});

test("新幹線に乗っている間に出発地より後ろへ戻った点を取り除く", () => {
  const corrected = correctEntries([
    activity(0, 92 * MINUTE, NAGOYA, SHINAGAWA, "IN_TRAIN"),
    path([
      [Number(MINUTE), between(NAGOYA, SHINAGAWA, 0.01)],
      [29 * MINUTE, TSU],
      [84 * MINUTE, SHIN_YOKOHAMA],
      [90 * MINUTE, between(SHIN_YOKOHAMA, SHINAGAWA, 0.8)],
    ]),
  ]);

  const [track] = pathsOf(corrected);
  expect(track?.times).toStrictEqual([Number(MINUTE), 84 * MINUTE, 90 * MINUTE]);
});
