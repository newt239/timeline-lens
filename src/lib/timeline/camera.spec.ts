import { expect, test } from "vite-plus/test";

import { toWorld } from "#/lib/geo";
import { planCameraPath, planOverview } from "#/lib/timeline/camera";
import { hideRouteZones } from "#/lib/timeline/home-zone";
import { buildRoute, planPlayback, positionAt } from "#/lib/timeline/route";

import type { LatLng } from "#/lib/geo";
import type { Camera } from "#/lib/timeline/camera";
import type { HomeZone } from "#/lib/timeline/home-zone";
import type { TimelineEntry } from "#/lib/timeline/types";

const DAY = 86_400_000;
const HOUR = 3_600_000;
const HOME = { lat: 35.66, lng: 139.7 };
const WORK = { lat: 35.68, lng: 139.77 };
const VIEWPORT = { height: 600, width: 1000 };

const move = (day: number, hour: number, from: LatLng, to: LatLng): TimelineEntry => ({
  activityType: "IN_TRAIN",
  distanceMeters: 0,
  end: day * DAY + (hour + 1) * HOUR,
  from,
  kind: "activity",
  path: [],
  start: day * DAY + hour * HOUR,
  to,
});

const commute = (day: number) => [move(day, 8, HOME, WORK), move(day, 18, WORK, HOME)];

const replay = (entries: TimelineEntry[], isSteady = true, zoomOffset = 0) => {
  const route = buildRoute(entries);
  const playback = planPlayback(route);
  const camera = planCameraPath(route, playback, {
    isSteady,
    viewport: VIEWPORT,
    zoomOffset,
  });
  const frames = Array.from({ length: 6001 }, (_, index) => {
    const progress = index / 6000;
    return { camera: camera(progress)!, position: positionAt(route, playback.pace(progress))! };
  });
  return { frames, route };
};

const screenOffset = ({ center, zoom }: Camera, point: LatLng) => {
  const scale = 256 * 2 ** zoom;
  const from = toWorld(center);
  const to = toWorld(point);
  return { x: (to.x - from.x) * scale, y: (to.y - from.y) * scale };
};

test("主要な行動圏の中では地図を動かさない", () => {
  const { frames } = replay([
    ...Array.from({ length: 20 }, (_, day) => commute(day)).flat(),
    move(20, 8, HOME, { lat: 34.7, lng: 135.5 }),
  ]);
  const commuting = frames.filter(({ position }) => position.time < 20 * DAY);
  const lngs = commuting.map(({ camera }) => camera.center.lng);
  expect(commuting.length).toBeGreaterThan(100);
  expect(Math.max(...lngs) - Math.min(...lngs)).toBeLessThan(1e-9);
});

test("行動圏から出るときは現在地を画面内に保ったまま中央へ寄せ、地図を急に動かさない", () => {
  const { frames } = replay([
    ...Array.from({ length: 20 }, (_, day) => commute(day)).flat(),
    move(20, 8, HOME, { lat: 34.7, lng: 135.5 }),
  ]);
  for (const { camera, position } of frames) {
    const { x, y } = screenOffset(camera, position.point);
    expect(Math.abs(x)).toBeLessThan(VIEWPORT.width * 0.45);
    expect(Math.abs(y)).toBeLessThan(VIEWPORT.height * 0.45);
  }
  const last = frames.at(-1)!;
  expect(Math.abs(screenOffset(last.camera, last.position.point).x)).toBeLessThan(1);
});

test("通った範囲が画面に収まるときは最後まで地図を動かさない", () => {
  const { frames } = replay([move(0, 8, HOME, { lat: 35.6601, lng: 139.7001 })]);
  expect(new Set(frames.map(({ camera }) => camera.center.lng)).size).toBe(1);
});

test("最後の全体表示では通ったところがすべて画面に収まる", () => {
  const { frames, route } = replay([
    ...commute(0),
    move(1, 8, HOME, { lat: 43.06, lng: 141.35 }),
    move(2, 8, { lat: 43.06, lng: 141.35 }, { lat: 26.21, lng: 127.68 }),
  ]);
  const { camera } = frames.at(-1)!;
  const overview = planOverview(route, camera, VIEWPORT);
  expect(overview(0).zoom).toBe(camera.zoom);
  expect(overview(0).center.lat).toBeCloseTo(camera.center.lat, 9);
  expect(overview(1).zoom).toBeLessThan(camera.zoom);
  for (const { points } of route.segments) {
    for (const point of points) {
      const { x, y } = screenOffset(overview(1), point);
      expect(Math.abs(x)).toBeLessThanOrEqual(VIEWPORT.width / 2);
      expect(Math.abs(y)).toBeLessThanOrEqual(VIEWPORT.height / 2);
    }
  }
});

test("揺れを抑えないときは現在地を常に中央に置き、倍率は抑えるときと同じにする", () => {
  const entries = [
    ...Array.from({ length: 20 }, (_, day) => commute(day)).flat(),
    move(20, 8, HOME, { lat: 34.7, lng: 135.5 }),
  ];
  const steady = replay(entries).frames;
  const centered = replay(entries, false).frames;
  expect(centered.map(({ camera }) => camera.zoom)).toStrictEqual(
    steady.map(({ camera }) => camera.zoom),
  );
  for (const { camera, position } of centered) {
    expect(camera.center.lng).toBeCloseTo(position.point.lng, 9);
  }
});

test("表示範囲を広めにすると地上の倍率を1段階引く", () => {
  const entries = Array.from({ length: 5 }, (_, day) => commute(day)).flat();
  const zoomOf = (zoomOffset: number) => replay(entries, true, zoomOffset).frames[0]!.camera.zoom;
  expect(zoomOf(-1)).toBe(zoomOf(0) - 1);
});

test("基準の短辺を指定すると、その大きさの画面と同じ範囲を映す倍率にする", () => {
  const entries = Array.from({ length: 5 }, (_, day) => commute(day)).flat();
  const route = buildRoute(entries);
  const playback = planPlayback(route);
  const options = { isSteady: true, zoomOffset: 0 };
  const reference = planCameraPath(route, playback, {
    ...options,
    viewport: { height: 360, width: 360 },
  });
  const video = planCameraPath(route, playback, {
    ...options,
    referenceShortSidePx: 360,
    viewport: { height: 1080, width: 1080 },
  });
  expect(video(0)!.zoom).toBeCloseTo(reference(0)!.zoom + Math.log2(3), 9);
  expect(video(0.5)!.center.lng).toBeCloseTo(reference(0.5)!.center.lng, 9);
});

const zoomWithZones = (entries: TimelineEntry[], hiddenZones: HomeZone[]) => {
  const route = hideRouteZones(buildRoute(entries), hiddenZones);
  const camera = planCameraPath(route, planPlayback(route), {
    hiddenZones,
    isSteady: true,
    viewport: VIEWPORT,
    zoomOffset: 0,
  });
  return camera(0.5)!.zoom;
};

const NEAR = { lat: 35.661, lng: 139.701 };
const strolls = Array.from({ length: 20 }, (_, day) => [
  move(day, 6, HOME, NEAR),
  move(day, 7, NEAR, HOME),
  move(day, 9, HOME, NEAR),
  move(day, 10, NEAR, HOME),
]).flat();

test("隠した範囲の中にいる時間が長くても、地上の倍率は見えている移動から決める", () => {
  const zoom = zoomWithZones([...strolls, ...commute(20)], [{ center: HOME, radiusMeters: 1000 }]);
  expect(zoom).toBeLessThan(17);
});

test("移動がすべて隠した範囲の中にあるときは、その範囲が画面に収まる倍率にする", () => {
  expect(zoomWithZones(strolls, [{ center: HOME, radiusMeters: 5000 }])).toBe(12);
  expect(zoomWithZones(strolls, [{ center: HOME, radiusMeters: 10_000 }])).toBe(11);
});
