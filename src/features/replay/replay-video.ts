import { createElement } from "react";

import { HouseIcon } from "@phosphor-icons/react";

import { createReplayCard, readIconPath } from "#/features/replay/replay-card";
import { planTileLevels } from "#/features/replay/tile-levels";
import { toWorld } from "#/lib/geo";
import { routeCellSize, thinSequence } from "#/lib/thin";
import { planCameraPath, planOverview } from "#/lib/timeline/camera";
import { activityColor } from "#/lib/timeline/labels";
import { drawnPoints, positionAt } from "#/lib/timeline/route";

import type { LatLng, WorldPoint } from "#/lib/geo";
import type { Camera, CameraOptions } from "#/lib/timeline/camera";
import type { HomeZone } from "#/lib/timeline/home-zone";
import type { Playback, Route, RoutePosition } from "#/lib/timeline/route";

export type VideoProgress = { phase: "tiles" | "record"; ratio: number };

export const VIDEO_ASPECTS = {
  "16:9": { height: 720, width: 1280 },
  "1:1": { height: 1080, width: 1080 },
  "4:3": { height: 960, width: 1280 },
  "9:16": { height: 1280, width: 720 },
} as const;

export type VideoAspect = keyof typeof VIDEO_ASPECTS;

type Size = { width: number; height: number };

type VideoOptions = {
  route: Route;
  isSteady: boolean;
  zoomOffset: number;
  isThinned: boolean;
  playback: Playback;
  aspect: VideoAspect;
  hiddenZones: HomeZone[];
  showsActivity: boolean;
  showsCard: boolean;
  showsTime: boolean;
  onProgress: (progress: VideoProgress) => void;
};

const FPS = 60;
const END_HOLD_SECONDS = 1;
const OVERVIEW_SECONDS = 1;
const OVERVIEW_HOLD_SECONDS = 1;
const CAMERA_REFERENCE_SHORT_SIDE_PX = 432;
const TILE_SIZE = 256;
const MAX_TILES = 3000;
const BACKDROP_LEVELS = 3;
const TILE_FADE_START = 0.25;
const TILE_FADE_SPAN = 0.5;
const MAX_TILE_BIAS = 3;
const MIN_POINT_GAP_PX = 1.5;
const EQUATOR_METERS = 40_075_016.686;

export const CAN_EXPORT_VIDEO = typeof VideoEncoder !== "undefined";

type ProjectedSegment = { color: string; xs: Float64Array; ys: Float64Array };

type ProjectedZone = WorldPoint & { radius: number };

const projectZones = (zones: HomeZone[]): ProjectedZone[] =>
  zones.map(({ center, radiusMeters }) => ({
    ...toWorld(center),
    radius: radiusMeters / (EQUATOR_METERS * Math.cos((center.lat * Math.PI) / 180)),
  }));

const HIDDEN_ZONE_ICON_RATIO = 0.55;
const ICON_VIEW_BOX = 256;

const ATTRIBUTION_INSET = 12;
const ATTRIBUTION_HEIGHT = 24;
const ATTRIBUTION_PADDING = 12;

type View = { centerX: number; centerY: number; scale: number };

type Frame = {
  camera: Camera;
  position: RoutePosition;
  tileLevel: number;
  activeZone: number | undefined;
};

const project = (points: LatLng[], color: string): ProjectedSegment => {
  const xs = new Float64Array(points.length);
  const ys = new Float64Array(points.length);
  for (const [index, point] of points.entries()) {
    const world = toWorld(point);
    xs[index] = world.x;
    ys[index] = world.y;
  }
  return { color, xs, ys };
};

const projectSegments = (route: Route): ProjectedSegment[] =>
  route.segments.map((segment) =>
    project(drawnPoints(segment), activityColor(segment.activityType)),
  );

const projectStrokes = (
  route: Route,
  segments: ProjectedSegment[],
  zoom: number | undefined,
): ProjectedSegment[][] => {
  if (zoom === undefined) {
    return segments.map((segment) => [segment]);
  }
  const lat = route.segments[0]?.points[0]?.lat ?? 0;
  return thinSequence(
    route.segments.map(drawnPoints),
    segments.map((segment) => segment.color),
    routeCellSize(zoom, lat),
  ).map((runs, index) => runs.map((run) => project(run, segments[index]?.color ?? "")));
};

const viewOf = ({ center, zoom }: Camera): View => {
  const world = toWorld(center);
  return { centerX: world.x, centerY: world.y, scale: TILE_SIZE * 2 ** zoom };
};

const toScreen = (size: Size, view: View, x: number, y: number) => ({
  x: size.width / 2 + (x - view.centerX) * view.scale,
  y: size.height / 2 + (y - view.centerY) * view.scale,
});

const planFrames = (route: Route, playback: Playback, options: CameraOptions) => {
  const cameraPath = planCameraPath(route, playback, options);
  const moving = Math.max(2, Math.round((playback.durationMs / 1000) * FPS) + 1);
  const frames: Omit<Frame, "tileLevel">[] = [];
  for (let index = 0; index < moving; index += 1) {
    const progress = index / (moving - 1);
    const position = positionAt(route, playback.pace(progress));
    const camera = cameraPath(progress);
    if (position && camera) {
      frames.push({
        activeZone: route.segments[position.segmentIndex]?.hiddenZone,
        camera,
        position,
      });
    }
  }
  const last = frames.at(-1);
  if (!last) {
    return frames;
  }
  const overview = planOverview(route, last.camera, options.viewport);
  const ending = Math.round((END_HOLD_SECONDS + OVERVIEW_SECONDS + OVERVIEW_HOLD_SECONDS) * FPS);
  for (let index = 1; index <= ending; index += 1) {
    const ratio = (index / FPS - END_HOLD_SECONDS) / OVERVIEW_SECONDS;
    frames.push({
      activeZone: last.activeZone,
      camera: overview(Math.min(1, Math.max(0, ratio))),
      position: last.position,
    });
  }
  return frames;
};

const tileKeysAt = (size: Size, camera: Camera, tileZoom: number) => {
  const worldSize = TILE_SIZE * 2 ** tileZoom;
  const pixelRatio = 2 ** (camera.zoom - tileZoom);
  const center = toWorld(camera.center);
  const left = center.x * worldSize - size.width / 2 / pixelRatio;
  const right = center.x * worldSize + size.width / 2 / pixelRatio;
  const top = center.y * worldSize - size.height / 2 / pixelRatio;
  const bottom = center.y * worldSize + size.height / 2 / pixelRatio;
  const limit = 2 ** tileZoom;
  const keys: string[] = [];
  for (let x = Math.floor(left / TILE_SIZE); x <= Math.floor(right / TILE_SIZE); x += 1) {
    for (let y = Math.floor(top / TILE_SIZE); y <= Math.floor(bottom / TILE_SIZE); y += 1) {
      if (y >= 0 && y < limit) {
        keys.push(`${tileZoom}/${x}/${y}`);
      }
    }
  }
  return keys;
};

const backdropZoom = (tileZoom: number) => Math.max(0, tileZoom - BACKDROP_LEVELS);

const tileLevelsOf = (tileLevel: number) => {
  const base = Math.floor(tileLevel);
  const fade = Math.min(1, Math.max(0, (tileLevel - base - TILE_FADE_START) / TILE_FADE_SPAN));
  return { base, fade };
};

const frameTileKeys = (size: Size, { camera, tileLevel }: Pick<Frame, "camera" | "tileLevel">) => {
  const { base, fade } = tileLevelsOf(tileLevel);
  return [
    ...tileKeysAt(size, camera, backdropZoom(base)),
    ...(fade < 1 ? tileKeysAt(size, camera, base) : []),
    ...(fade > 0 ? tileKeysAt(size, camera, base + 1) : []),
  ];
};

const assignTileLevels = (frames: Omit<Frame, "tileLevel">[], size: Size) => {
  const zooms = frames.map(({ camera }) => camera.zoom);
  for (let bias = 0; ; bias += 1) {
    const settledBias = Math.max(0, bias - MAX_TILE_BIAS);
    const transitionBias = Math.min(MAX_TILE_BIAS, bias);
    const levels = planTileLevels(zooms, settledBias, transitionBias);
    const planned = frames.map((frame, index) => ({ ...frame, tileLevel: levels[index] ?? 0 }));
    const keys = new Set<string>();
    for (const frame of planned) {
      for (const key of frameTileKeys(size, frame)) {
        keys.add(key);
      }
    }
    if (keys.size <= MAX_TILES || settledBias >= MAX_TILE_BIAS) {
      return { frames: planned, keys: [...keys] };
    }
  }
};

const loadImage = async (url: string) => {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  try {
    await image.decode();
    return image;
  } catch {
    return;
  }
};

const loadTiles = async (keys: string[], onProgress: (ratio: number) => void) => {
  const tiles = new Map<string, HTMLImageElement>();
  let done = 0;
  let next = 0;
  const worker = async () => {
    while (next < keys.length) {
      const key = keys[next];
      next += 1;
      if (key) {
        const [zoom = 0, x = 0, y = 0] = key.split("/").map(Number);
        const limit = 2 ** zoom;
        const image = await loadImage(
          `https://tile.openstreetmap.org/${zoom}/${((x % limit) + limit) % limit}/${y}.png`,
        );
        if (image) {
          tiles.set(key, image);
        }
      }
      done += 1;
      onProgress(done / Math.max(1, keys.length));
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return tiles;
};

const drawTiles = (
  context: CanvasRenderingContext2D,
  size: Size,
  view: View,
  camera: Camera,
  tileZoom: number,
  tiles: Map<string, HTMLImageElement>,
) => {
  const tileSize = view.scale / 2 ** tileZoom;
  for (const key of tileKeysAt(size, camera, tileZoom)) {
    const image = tiles.get(key);
    if (image) {
      const [, x = 0, y = 0] = key.split("/").map(Number);
      const corner = toScreen(size, view, x / 2 ** tileZoom, y / 2 ** tileZoom);
      const left = Math.floor(corner.x);
      const top = Math.floor(corner.y);
      context.drawImage(
        image,
        left,
        top,
        Math.ceil(corner.x + tileSize) - left,
        Math.ceil(corner.y + tileSize) - top,
      );
    }
  }
};

const tracePath = (
  context: CanvasRenderingContext2D,
  size: Size,
  view: View,
  segment: ProjectedSegment,
  limit: number,
  tip?: WorldPoint,
) => {
  const count = Math.min(limit, segment.xs.length);
  let lastX = Number.NaN;
  let lastY = Number.NaN;
  for (let index = 0; index < count; index += 1) {
    const { x, y } = toScreen(size, view, segment.xs[index] ?? 0, segment.ys[index] ?? 0);
    if (index === 0) {
      context.moveTo(x, y);
    } else if (
      index === count - 1 ||
      Math.abs(x - lastX) + Math.abs(y - lastY) >= MIN_POINT_GAP_PX
    ) {
      context.lineTo(x, y);
    } else {
      continue;
    }
    lastX = x;
    lastY = y;
  }
  if (tip) {
    const { x, y } = toScreen(size, view, tip.x, tip.y);
    context.lineTo(x, y);
  }
};

const drawFrame = (
  context: CanvasRenderingContext2D,
  size: Size,
  segments: ProjectedSegment[],
  strokes: ProjectedSegment[][],
  zones: ProjectedZone[],
  zoneIcon: Path2D,
  frame: Frame,
  tiles: Map<string, HTMLImageElement>,
  drawCard: ReturnType<typeof createReplayCard> | undefined,
) => {
  const { activeZone, camera, position, tileLevel } = frame;
  const view = viewOf(camera);

  context.fillStyle = "#e9ecef";
  context.fillRect(0, 0, size.width, size.height);
  const { base, fade } = tileLevelsOf(tileLevel);
  drawTiles(context, size, view, camera, backdropZoom(base), tiles);
  if (fade < 1) {
    drawTiles(context, size, view, camera, base, tiles);
  }
  if (fade > 0) {
    context.globalAlpha = fade;
    drawTiles(context, size, view, camera, base + 1, tiles);
    context.globalAlpha = 1;
  }

  context.lineCap = "round";
  context.lineJoin = "round";
  const tip = toWorld(position.point);
  const current = activeZone === undefined ? segments[position.segmentIndex] : undefined;
  const traveled = [
    ...strokes.slice(0, position.segmentIndex).flat(),
    ...(current ? [current] : []),
  ];
  const traceTraveled = (segment: ProjectedSegment) => {
    const isCurrent = segment === current;
    tracePath(
      context,
      size,
      view,
      segment,
      isCurrent ? position.pointIndex + 1 : segment.xs.length,
      isCurrent ? tip : undefined,
    );
  };
  context.beginPath();
  for (const segment of traveled) {
    traceTraveled(segment);
  }
  context.globalAlpha = 0.9;
  context.strokeStyle = "#ffffff";
  context.lineWidth = 12;
  context.stroke();
  context.globalAlpha = 1;
  context.lineWidth = 7;
  for (const [index, segment] of traveled.entries()) {
    if (segment.color !== traveled[index - 1]?.color) {
      context.beginPath();
    }
    traceTraveled(segment);
    if (segment.color !== traveled[index + 1]?.color) {
      context.strokeStyle = segment.color;
      context.stroke();
    }
  }

  for (const zone of zones) {
    const { x, y } = toScreen(size, view, zone.x, zone.y);
    const radius = zone.radius * view.scale;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = "#212529";
    context.fill();
    const iconScale = (radius * HIDDEN_ZONE_ICON_RATIO * 2) / ICON_VIEW_BOX;
    context.save();
    context.translate(x - radius * HIDDEN_ZONE_ICON_RATIO, y - radius * HIDDEN_ZONE_ICON_RATIO);
    context.scale(iconScale, iconScale);
    context.fillStyle = "#ffffff";
    context.fill(zoneIcon);
    context.restore();
  }

  if (activeZone === undefined) {
    const marker = toScreen(size, view, tip.x, tip.y);
    context.beginPath();
    context.arc(marker.x, marker.y, 11, 0, Math.PI * 2);
    context.fillStyle = "#1971c2";
    context.fill();
    context.lineWidth = 4;
    context.strokeStyle = "#ffffff";
    context.stroke();
  }

  drawCard?.(context, position);

  const attribution = "© OpenStreetMap contributors";
  context.font = "14px system-ui, -apple-system, sans-serif";
  const pillWidth = context.measureText(attribution).width + ATTRIBUTION_PADDING * 2;
  const left = size.width - pillWidth - ATTRIBUTION_INSET;
  const top = size.height - ATTRIBUTION_HEIGHT - ATTRIBUTION_INSET;
  context.fillStyle = "rgba(255, 255, 255, 0.6)";
  context.beginPath();
  context.roundRect(left, top, pillWidth, ATTRIBUTION_HEIGHT, ATTRIBUTION_HEIGHT / 2);
  context.fill();
  context.fillStyle = "#212529";
  context.textBaseline = "middle";
  context.fillText(attribution, left + ATTRIBUTION_PADDING, top + ATTRIBUTION_HEIGHT / 2 + 1);
};

const yieldToBrowser = async () =>
  new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.addEventListener("message", () => {
      channel.port1.close();
      resolve();
    });
    channel.port1.start();
    channel.port2.postMessage(undefined);
  });

export const recordReplayVideo = async ({
  route,
  isSteady,
  zoomOffset,
  isThinned,
  playback,
  aspect,
  hiddenZones,
  showsActivity,
  showsCard,
  showsTime,
  onProgress,
}: VideoOptions) => {
  const size = VIDEO_ASPECTS[aspect];
  const {
    BufferTarget,
    CanvasSource,
    getFirstEncodableVideoCodec,
    Mp4OutputFormat,
    Output,
    QUALITY_HIGH,
  } = await import("mediabunny");
  const codec = await getFirstEncodableVideoCodec(["avc", "vp9", "av1"], {
    height: size.height,
    quality: QUALITY_HIGH,
    width: size.width,
  });
  if (!CAN_EXPORT_VIDEO || !codec) {
    throw new Error("このブラウザは動画の書き出しに対応していません。");
  }

  const { frames, keys } = assignTileLevels(
    planFrames(route, playback, {
      hiddenZones,
      isSteady,
      referenceShortSidePx: CAMERA_REFERENCE_SHORT_SIDE_PX,
      viewport: size,
      zoomOffset,
    }),
    size,
  );
  const tiles = await loadTiles(keys, (ratio) => {
    onProgress({ phase: "tiles", ratio });
  });

  const canvas = document.createElement("canvas");
  canvas.className = "tabular-nums";
  canvas.hidden = true;
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) {
    throw new Error("動画を描画できませんでした。");
  }

  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new BufferTarget(),
  });
  const source = new CanvasSource(canvas, { codec, quality: QUALITY_HIGH });
  output.addVideoTrack(source, { frameRate: FPS });
  const segments = projectSegments(route);
  const drawCard = showsCard
    ? createReplayCard(
        showsActivity ? route.segments.map(({ activityType }) => activityType) : [],
        showsTime,
      )
    : undefined;
  const closestZoom = frames.reduce((zoom, { camera }) => Math.max(zoom, camera.zoom), 0);
  const strokes = projectStrokes(route, segments, isThinned ? closestZoom : undefined);
  const zones = projectZones(hiddenZones);
  const zoneIcon = readIconPath(createElement(HouseIcon, { weight: "fill" }));
  document.body.append(canvas);
  try {
    await output.start();
    let yieldedAt = performance.now();
    for (const [index, frame] of frames.entries()) {
      drawFrame(context, size, segments, strokes, zones, zoneIcon, frame, tiles, drawCard);
      await source.add(index / FPS, 1 / FPS);
      if (performance.now() - yieldedAt > 50) {
        onProgress({ phase: "record", ratio: (index + 1) / frames.length });
        await yieldToBrowser();
        yieldedAt = performance.now();
      }
    }
    await output.finalize();
  } catch (error) {
    await output.cancel();
    throw error;
  } finally {
    canvas.remove();
  }
  const { buffer } = output.target;
  if (!buffer) {
    throw new Error("動画を書き出せませんでした。");
  }
  return new Blob([buffer], { type: "video/mp4" });
};
