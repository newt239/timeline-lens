import { formatDate, formatDistance, formatTime } from "#/lib/date";
import { stepCamera, targetCamera } from "#/lib/timeline/camera";
import { activityColor, activityLabel } from "#/lib/timeline/labels";
import { positionAt } from "#/lib/timeline/route";

import type { LatLng } from "#/lib/geo";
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
const FPS = 30;
const TILE_SIZE = 256;
const MAX_TILE_ZOOM = 19;
const MAX_TILES = 600;
const TILE_CONCURRENCY = 6;
const TILE_URL = "https://tile.openstreetmap.org";

const MIME_TYPES = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

export const pickVideoMimeType = () =>
  typeof MediaRecorder === "undefined"
    ? undefined
    : MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));

export const videoExtension = (mimeType: string) =>
  mimeType.startsWith("video/mp4") ? "mp4" : "webm";

const project = ({ lat, lng }: LatLng, zoom: number) => {
  const scale = TILE_SIZE * 2 ** zoom;
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
};

type Frame = { camera: Camera; position: RoutePosition; tileZoom: number };

const planFrames = (route: Route, playbackMs: number) => {
  const count = Math.max(2, Math.round((playbackMs / 1000) * FPS));
  const frames: { camera: Camera; position: RoutePosition }[] = [];
  let camera: Camera | undefined;
  for (let index = 0; index < count; index += 1) {
    const clock = (route.totalClock * index) / (count - 1);
    const position = positionAt(route, clock);
    const target = targetCamera(route, clock, playbackMs, HEIGHT);
    if (position && target) {
      camera = stepCamera(camera, target, 1000 / FPS);
      frames.push({ camera, position });
    }
  }
  return frames;
};

const tileKeysFor = ({ camera, tileZoom }: Pick<Frame, "camera" | "tileZoom">) => {
  const scale = 2 ** (camera.zoom - tileZoom);
  const center = project(camera.center, tileZoom);
  const halfWidth = WIDTH / 2 / scale;
  const halfHeight = HEIGHT / 2 / scale;
  const limit = 2 ** tileZoom;
  const keys: string[] = [];
  for (
    let x = Math.floor((center.x - halfWidth) / TILE_SIZE);
    x <= Math.floor((center.x + halfWidth) / TILE_SIZE);
    x += 1
  ) {
    for (
      let y = Math.floor((center.y - halfHeight) / TILE_SIZE);
      y <= Math.floor((center.y + halfHeight) / TILE_SIZE);
      y += 1
    ) {
      if (y >= 0 && y < limit) {
        keys.push(`${tileZoom}/${x}/${y}`);
      }
    }
  }
  return keys;
};

const assignTileZooms = (frames: { camera: Camera; position: RoutePosition }[]) => {
  for (let bias = 0; ; bias += 1) {
    const planned = frames.map((frame) => ({
      ...frame,
      tileZoom: Math.max(0, Math.min(MAX_TILE_ZOOM, Math.round(frame.camera.zoom) - bias)),
    }));
    const keys = new Set(planned.flatMap((frame) => tileKeysFor(frame)));
    if (keys.size <= MAX_TILES || bias >= 3) {
      return { frames: planned, keys: [...keys] };
    }
  }
};

const tileUrl = (key: string) => {
  const [zoom = 0, x = 0, y = 0] = key.split("/").map(Number);
  const limit = 2 ** zoom;
  return `${TILE_URL}/${zoom}/${((x % limit) + limit) % limit}/${y}.png`;
};

const loadImage = async (url: string) =>
  new Promise<HTMLImageElement | undefined>((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.addEventListener("load", () => {
      resolve(image);
    });
    image.addEventListener("error", () => {
      resolve(undefined);
    });
    image.src = url;
  });

const loadTiles = async (keys: string[], onProgress: (ratio: number) => void) => {
  const tiles = new Map<string, HTMLImageElement>();
  let done = 0;
  let next = 0;
  const worker = async () => {
    while (next < keys.length) {
      const key = keys[next];
      next += 1;
      if (key) {
        const image = await loadImage(tileUrl(key));
        if (image) {
          tiles.set(key, image);
        }
      }
      done += 1;
      onProgress(done / Math.max(1, keys.length));
    }
  };
  await Promise.all(Array.from({ length: TILE_CONCURRENCY }, worker));
  return tiles;
};

const roundedRect = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) => {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
};

const drawFrame = (
  context: CanvasRenderingContext2D,
  route: Route,
  frame: Frame,
  tiles: Map<string, HTMLImageElement>,
) => {
  const { camera, position, tileZoom } = frame;
  const scale = 2 ** (camera.zoom - tileZoom);
  const center = project(camera.center, tileZoom);
  const toScreen = (point: LatLng) => {
    const projected = project(point, tileZoom);
    return {
      x: WIDTH / 2 + (projected.x - center.x) * scale,
      y: HEIGHT / 2 + (projected.y - center.y) * scale,
    };
  };

  context.fillStyle = "#e9ecef";
  context.fillRect(0, 0, WIDTH, HEIGHT);
  for (const key of tileKeysFor(frame)) {
    const image = tiles.get(key);
    const [, x = 0, y = 0] = key.split("/").map(Number);
    if (image) {
      context.drawImage(
        image,
        WIDTH / 2 + (x * TILE_SIZE - center.x) * scale,
        HEIGHT / 2 + (y * TILE_SIZE - center.y) * scale,
        TILE_SIZE * scale + 0.5,
        TILE_SIZE * scale + 0.5,
      );
    }
  }

  context.lineCap = "round";
  context.lineJoin = "round";
  const stroke = (points: LatLng[], color: string, width: number, alpha: number) => {
    if (points.length < 2) {
      return;
    }
    context.globalAlpha = alpha;
    context.strokeStyle = color;
    context.lineWidth = width;
    context.beginPath();
    for (const [index, point] of points.entries()) {
      const { x, y } = toScreen(point);
      if (index === 0) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
    }
    context.stroke();
    context.globalAlpha = 1;
  };

  for (const segment of route.segments) {
    stroke(segment.points, activityColor(segment.activityType), 4, 0.3);
  }
  for (const [index, segment] of route.segments.entries()) {
    if (index > position.segmentIndex) {
      break;
    }
    const points =
      index < position.segmentIndex
        ? segment.points
        : [...segment.points.slice(0, position.pointIndex + 1), position.point];
    stroke(points, "#ffffff", 12, 0.9);
    stroke(points, activityColor(segment.activityType), 7, 1);
  }

  const marker = toScreen(position.point);
  context.beginPath();
  context.arc(marker.x, marker.y, 11, 0, Math.PI * 2);
  context.fillStyle = "#1971c2";
  context.fill();
  context.lineWidth = 4;
  context.strokeStyle = "#ffffff";
  context.stroke();

  const title = `${formatDate(position.time)} ${formatTime(position.time)}`;
  const detail = `${activityLabel(position.activityType)}  ${formatDistance(position.distance)}`;
  context.font = "bold 34px system-ui, -apple-system, 'Hiragino Sans', 'Noto Sans JP', sans-serif";
  const titleWidth = context.measureText(title).width;
  context.font = "bold 24px system-ui, -apple-system, 'Hiragino Sans', 'Noto Sans JP', sans-serif";
  const detailWidth = context.measureText(detail).width;
  roundedRect(context, 28, 28, Math.max(titleWidth, detailWidth) + 48, 112, 20);
  context.fillStyle = "rgba(255, 255, 255, 0.92)";
  context.fill();
  context.fillStyle = "#212529";
  context.textBaseline = "top";
  context.font = "bold 34px system-ui, -apple-system, 'Hiragino Sans', 'Noto Sans JP', sans-serif";
  context.fillText(title, 52, 46);
  context.font = "bold 24px system-ui, -apple-system, 'Hiragino Sans', 'Noto Sans JP', sans-serif";
  context.fillText(detail, 52, 94);

  const attribution = "© OpenStreetMap contributors";
  context.font = "14px system-ui, -apple-system, sans-serif";
  const attributionWidth = context.measureText(attribution).width;
  context.fillStyle = "rgba(255, 255, 255, 0.8)";
  context.fillRect(WIDTH - attributionWidth - 16, HEIGHT - 24, attributionWidth + 16, 24);
  context.fillStyle = "#212529";
  context.fillText(attribution, WIDTH - attributionWidth - 8, HEIGHT - 19);
};

const wait = async (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

export const recordReplayVideo = async ({ route, playbackMs, onProgress }: VideoOptions) => {
  const mimeType = pickVideoMimeType();
  if (!mimeType) {
    throw new Error("このブラウザは動画の書き出しに対応していません。");
  }
  const { frames, keys } = assignTileZooms(planFrames(route, playbackMs));
  const tiles = await loadTiles(keys, (ratio) => {
    onProgress({ phase: "tiles", ratio });
  });

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("動画を描画できませんでした。");
  }
  const stream = canvas.captureStream(FPS);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
  const chunks: Blob[] = [];
  recorder.addEventListener("dataavailable", (event) => {
    if (event.data.size > 0) {
      chunks.push(event.data);
    }
  });
  const stopped = new Promise<void>((resolve) => {
    recorder.addEventListener("stop", () => {
      resolve();
    });
  });

  const first = frames[0];
  if (first) {
    drawFrame(context, route, first, tiles);
  }
  recorder.start();
  const startedAt = performance.now();
  for (const [index, frame] of frames.entries()) {
    drawFrame(context, route, frame, tiles);
    onProgress({ phase: "record", ratio: (index + 1) / frames.length });
    await wait(Math.max(0, startedAt + ((index + 1) * 1000) / FPS - performance.now()));
  }
  recorder.stop();
  await stopped;
  for (const track of stream.getTracks()) {
    track.stop();
  }
  return new Blob(chunks, { type: mimeType.split(";")[0] });
};
