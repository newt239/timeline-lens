import { formatDate, formatDistance, formatTime } from "#/lib/date";
import { toWorld } from "#/lib/geo";
import { planCameraPath } from "#/lib/timeline/camera";
import { activityColor, activityLabel } from "#/lib/timeline/labels";
import { planPace, positionAt } from "#/lib/timeline/route";

import type { WorldPoint } from "#/lib/geo";
import type { Camera } from "#/lib/timeline/camera";
import type { Route, RoutePosition } from "#/lib/timeline/route";

export type VideoProgress = { phase: "tiles" | "record"; ratio: number };

type VideoOptions = {
  route: Route;
  playbackMs: number;
  onProgress: (progress: VideoProgress) => void;
};

const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 60;
const END_HOLD_SECONDS = 1;
const TILE_SIZE = 256;
const MAX_TILES = 500;
const MIN_POINT_GAP_PX = 1.5;
const FONT_FAMILY = "system-ui, -apple-system, 'Hiragino Sans', 'Noto Sans JP', sans-serif";

export const CAN_EXPORT_VIDEO = typeof VideoEncoder !== "undefined";

type ProjectedSegment = { color: string; xs: Float64Array; ys: Float64Array };

type View = { centerX: number; centerY: number; scale: number };

type Frame = { camera: Camera; position: RoutePosition; tileZoom: number };

const projectSegments = (route: Route): ProjectedSegment[] =>
  route.segments.map((segment) => {
    const xs = new Float64Array(segment.points.length);
    const ys = new Float64Array(segment.points.length);
    for (const [index, point] of segment.points.entries()) {
      const world = toWorld(point);
      xs[index] = world.x;
      ys[index] = world.y;
    }
    return { color: activityColor(segment.activityType), xs, ys };
  });

const viewOf = ({ center, zoom }: Camera): View => {
  const world = toWorld(center);
  return { centerX: world.x, centerY: world.y, scale: TILE_SIZE * 2 ** zoom };
};

const toScreen = (view: View, x: number, y: number) => ({
  x: WIDTH / 2 + (x - view.centerX) * view.scale,
  y: HEIGHT / 2 + (y - view.centerY) * view.scale,
});

const planFrames = (route: Route, playbackMs: number) => {
  const pace = planPace(route);
  const cameraPath = planCameraPath(route, pace, playbackMs, HEIGHT);
  const moving = Math.max(2, Math.round((playbackMs / 1000) * FPS) + 1);
  const count = moving + Math.round(END_HOLD_SECONDS * FPS);
  const frames: { camera: Camera; position: RoutePosition }[] = [];
  for (let index = 0; index < count; index += 1) {
    const clock = pace(Math.min(index, moving - 1) / (moving - 1));
    const position = positionAt(route, clock);
    const camera = cameraPath(clock);
    if (position && camera) {
      frames.push({ camera, position });
    }
  }
  return frames;
};

const tileKeysAt = (camera: Camera, tileZoom: number) => {
  const worldSize = TILE_SIZE * 2 ** tileZoom;
  const pixelRatio = 2 ** (camera.zoom - tileZoom);
  const center = toWorld(camera.center);
  const left = center.x * worldSize - WIDTH / 2 / pixelRatio;
  const right = center.x * worldSize + WIDTH / 2 / pixelRatio;
  const top = center.y * worldSize - HEIGHT / 2 / pixelRatio;
  const bottom = center.y * worldSize + HEIGHT / 2 / pixelRatio;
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

const frameTileKeys = ({ camera, tileZoom }: Pick<Frame, "camera" | "tileZoom">) => [
  ...(tileZoom > 0 ? tileKeysAt(camera, tileZoom - 1) : []),
  ...tileKeysAt(camera, tileZoom),
];

const assignTileZooms = (frames: { camera: Camera; position: RoutePosition }[]) => {
  for (let bias = 0; ; bias += 1) {
    const planned = frames.map((frame) => ({
      ...frame,
      tileZoom: Math.max(0, Math.min(19, Math.round(frame.camera.zoom) - bias)),
    }));
    const keys = new Set(planned.flatMap((frame) => frameTileKeys(frame)));
    if (keys.size <= MAX_TILES || bias >= 3) {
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
  view: View,
  camera: Camera,
  tileZoom: number,
  tiles: Map<string, HTMLImageElement>,
) => {
  const size = view.scale / 2 ** tileZoom;
  for (const key of tileKeysAt(camera, tileZoom)) {
    const image = tiles.get(key);
    if (image) {
      const [, x = 0, y = 0] = key.split("/").map(Number);
      const corner = toScreen(view, x / 2 ** tileZoom, y / 2 ** tileZoom);
      const left = Math.floor(corner.x);
      const top = Math.floor(corner.y);
      context.drawImage(
        image,
        left,
        top,
        Math.ceil(corner.x + size) - left,
        Math.ceil(corner.y + size) - top,
      );
    }
  }
};

const tracePath = (
  context: CanvasRenderingContext2D,
  view: View,
  segment: ProjectedSegment,
  count: number,
  tip?: WorldPoint,
) => {
  context.beginPath();
  let lastX = Number.NaN;
  let lastY = Number.NaN;
  for (let index = 0; index < count; index += 1) {
    const { x, y } = toScreen(view, segment.xs[index] ?? 0, segment.ys[index] ?? 0);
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
    const { x, y } = toScreen(view, tip.x, tip.y);
    context.lineTo(x, y);
  }
};

const drawFrame = (
  context: CanvasRenderingContext2D,
  segments: ProjectedSegment[],
  frame: Frame,
  tiles: Map<string, HTMLImageElement>,
) => {
  const { camera, position, tileZoom } = frame;
  const view = viewOf(camera);

  context.fillStyle = "#e9ecef";
  context.fillRect(0, 0, WIDTH, HEIGHT);
  if (tileZoom > 0) {
    drawTiles(context, view, camera, tileZoom - 1, tiles);
  }
  drawTiles(context, view, camera, tileZoom, tiles);

  context.lineCap = "round";
  context.lineJoin = "round";
  context.globalAlpha = 0.3;
  context.lineWidth = 4;
  for (const segment of segments) {
    context.strokeStyle = segment.color;
    tracePath(context, view, segment, segment.xs.length);
    context.stroke();
  }
  context.globalAlpha = 1;

  const tip = toWorld(position.point);
  for (const [index, segment] of segments.entries()) {
    if (index > position.segmentIndex) {
      break;
    }
    const isCurrent = index === position.segmentIndex;
    tracePath(
      context,
      view,
      segment,
      isCurrent ? position.pointIndex + 1 : segment.xs.length,
      isCurrent ? tip : undefined,
    );
    context.globalAlpha = 0.9;
    context.strokeStyle = "#ffffff";
    context.lineWidth = 12;
    context.stroke();
    context.globalAlpha = 1;
    context.strokeStyle = segment.color;
    context.lineWidth = 7;
    context.stroke();
  }

  const marker = toScreen(view, tip.x, tip.y);
  context.beginPath();
  context.arc(marker.x, marker.y, 11, 0, Math.PI * 2);
  context.fillStyle = "#1971c2";
  context.fill();
  context.lineWidth = 4;
  context.strokeStyle = "#ffffff";
  context.stroke();

  const title = `${formatDate(position.time)} ${formatTime(position.time)}`;
  const detail = `${activityLabel(position.activityType)}  ${formatDistance(position.distance)}`;
  context.font = `bold 34px ${FONT_FAMILY}`;
  const titleWidth = context.measureText(title).width;
  context.font = `bold 24px ${FONT_FAMILY}`;
  const detailWidth = context.measureText(detail).width;
  context.beginPath();
  context.roundRect(28, 28, Math.max(titleWidth, detailWidth) + 48, 112, 20);
  context.fillStyle = "rgba(255, 255, 255, 0.92)";
  context.fill();
  context.fillStyle = "#212529";
  context.textBaseline = "top";
  context.font = `bold 34px ${FONT_FAMILY}`;
  context.fillText(title, 52, 46);
  context.font = `bold 24px ${FONT_FAMILY}`;
  context.fillText(detail, 52, 94);

  const attribution = "© OpenStreetMap contributors";
  context.font = "14px system-ui, -apple-system, sans-serif";
  const attributionWidth = context.measureText(attribution).width;
  context.fillStyle = "rgba(255, 255, 255, 0.8)";
  context.fillRect(WIDTH - attributionWidth - 16, HEIGHT - 24, attributionWidth + 16, 24);
  context.fillStyle = "#212529";
  context.fillText(attribution, WIDTH - attributionWidth - 8, HEIGHT - 19);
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

export const recordReplayVideo = async ({ route, playbackMs, onProgress }: VideoOptions) => {
  const {
    BufferTarget,
    CanvasSource,
    getFirstEncodableVideoCodec,
    Mp4OutputFormat,
    Output,
    QUALITY_HIGH,
  } = await import("mediabunny");
  const codec = await getFirstEncodableVideoCodec(["avc", "vp9", "av1"], {
    height: HEIGHT,
    quality: QUALITY_HIGH,
    width: WIDTH,
  });
  if (!CAN_EXPORT_VIDEO || !codec) {
    throw new Error("このブラウザは動画の書き出しに対応していません。");
  }

  const { frames, keys } = assignTileZooms(planFrames(route, playbackMs));
  const tiles = await loadTiles(keys, (ratio) => {
    onProgress({ phase: "tiles", ratio });
  });

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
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
  try {
    await output.start();
    let yieldedAt = performance.now();
    for (const [index, frame] of frames.entries()) {
      drawFrame(context, segments, frame, tiles);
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
  }
  const { buffer } = output.target;
  if (!buffer) {
    throw new Error("動画を書き出せませんでした。");
  }
  return new Blob([buffer], { type: "video/mp4" });
};
