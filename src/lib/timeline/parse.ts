import { haversineMeters, parseLatLng } from "#/lib/geo";

import type { LatLng } from "#/lib/geo";
import type {
  Activity,
  SemanticType,
  TimelineEntry,
  TimelineFormat,
  TrackPath,
  Visit,
} from "#/lib/timeline/types";

class UnsupportedFormatError extends Error {
  public override name = "UnsupportedFormatError";
}

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** ネストしたプロパティを安全にたどる */
const dig = (value: unknown, ...keys: string[]): unknown => {
  let current = value;
  for (const key of keys) {
    if (!isRecord(current)) {
      return undefined;
    }
    current = current[key];
  }
  return current;
};

const asString = (value: unknown) =>
  typeof value === "string" && value !== "" ? value : undefined;

const asNumber = (value: unknown) => {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) ? number : undefined;
};

const parseTime = (value: unknown) => {
  if (typeof value === "string") {
    // 旧形式の古いファイルは startTimestampMs に数字文字列が入っている
    const time = /^\d+$/u.test(value) ? Number(value) : Date.parse(value);
    return Number.isNaN(time) ? undefined : time;
  }
  return asNumber(value);
};

const normalizeActivityType = (value: unknown) =>
  asString(value)
    ?.trim()
    .toUpperCase()
    .replaceAll(/[\s-]+/gu, "_") ?? "UNKNOWN";

const normalizeSemanticType = (value: unknown): SemanticType => {
  const type = asString(value)?.toUpperCase() ?? "";
  if (type.includes("HOME")) {
    return "HOME";
  }
  if (type.includes("WORK")) {
    return "WORK";
  }
  return "OTHER";
};

const pathDistance = (points: LatLng[]) => {
  let total = 0;
  for (let index = 1; index < points.length; index++) {
    total += haversineMeters(points[index - 1]!, points[index]!);
  }
  return total;
};

const compactPoints = (values: unknown[], pick: (value: unknown) => unknown) =>
  values.map((value) => parseLatLng(pick(value))).filter((point) => point !== undefined);

/** 新形式 (端末上のタイムライン) の 1 セグメントを変換する。Android と iOS で座標や数値の表現が異なる */
const parseSemanticSegment = (segment: unknown): TimelineEntry[] => {
  const start = parseTime(dig(segment, "startTime"));
  const end = parseTime(dig(segment, "endTime"));
  if (start === undefined || end === undefined) {
    return [];
  }
  const entries: TimelineEntry[] = [];

  const visit = dig(segment, "visit");
  if (isRecord(visit)) {
    const candidate = visit.topCandidate;
    const location = parseLatLng(dig(candidate, "placeLocation"));
    if (location) {
      const entry: Visit = {
        end,
        kind: "visit",
        location,
        semanticType: normalizeSemanticType(dig(candidate, "semanticType")),
        start,
      };
      const placeId = asString(dig(candidate, "placeId")) ?? asString(dig(candidate, "placeID"));
      if (placeId) {
        entry.placeId = placeId;
      }
      entries.push(entry);
    }
  }

  const activity = dig(segment, "activity");
  if (isRecord(activity)) {
    const from = parseLatLng(activity.start);
    const to = parseLatLng(activity.end);
    if (from && to) {
      entries.push({
        activityType: normalizeActivityType(dig(activity, "topCandidate", "type")),
        distanceMeters: asNumber(activity.distanceMeters) ?? haversineMeters(from, to),
        end,
        from,
        kind: "activity",
        path: [],
        start,
        to,
      } satisfies Activity);
    }
  }

  const timelinePath = dig(segment, "timelinePath");
  if (Array.isArray(timelinePath)) {
    const points = compactPoints(timelinePath, (point) => dig(point, "point"));
    if (points.length > 0) {
      entries.push({ end, kind: "path", points, start } satisfies TrackPath);
    }
  }

  return entries;
};

const parseLegacyPlaceVisit = (placeVisit: UnknownRecord): Visit | undefined => {
  const start = parseTime(
    dig(placeVisit, "duration", "startTimestamp") ??
      dig(placeVisit, "duration", "startTimestampMs"),
  );
  const end = parseTime(
    dig(placeVisit, "duration", "endTimestamp") ?? dig(placeVisit, "duration", "endTimestampMs"),
  );
  const place = placeVisit.location;
  const location =
    parseLatLng(place) ??
    parseLatLng({ latitudeE7: placeVisit.centerLatE7, longitudeE7: placeVisit.centerLngE7 });
  if (start === undefined || end === undefined || !location) {
    return undefined;
  }
  const visit: Visit = {
    end,
    kind: "visit",
    location,
    semanticType: normalizeSemanticType(dig(place, "semanticType")),
    start,
  };
  const placeId = asString(dig(place, "placeId"));
  const name = asString(dig(place, "name"));
  const address = asString(dig(place, "address"));
  if (placeId) {
    visit.placeId = placeId;
  }
  if (name) {
    visit.name = name;
  }
  if (address) {
    visit.address = address;
  }
  return visit;
};

const parseLegacyActivitySegment = (segment: UnknownRecord): Activity | undefined => {
  const start = parseTime(
    dig(segment, "duration", "startTimestamp") ?? dig(segment, "duration", "startTimestampMs"),
  );
  const end = parseTime(
    dig(segment, "duration", "endTimestamp") ?? dig(segment, "duration", "endTimestampMs"),
  );
  const from = parseLatLng(segment.startLocation);
  const to = parseLatLng(segment.endLocation);
  if (start === undefined || end === undefined || !from || !to) {
    return undefined;
  }
  const waypoints = dig(segment, "waypointPath", "waypoints");
  const rawPoints = dig(segment, "simplifiedRawPath", "points");
  const path = Array.isArray(waypoints)
    ? compactPoints(waypoints, (point) => point)
    : Array.isArray(rawPoints)
      ? compactPoints(rawPoints, (point) => point)
      : [];
  return {
    activityType: normalizeActivityType(segment.activityType),
    distanceMeters:
      asNumber(segment.distance) ??
      asNumber(dig(segment, "waypointPath", "distanceMeters")) ??
      (path.length > 1 ? pathDistance([from, ...path, to]) : haversineMeters(from, to)),
    end,
    from,
    kind: "activity",
    path,
    start,
    to,
  };
};

const parseLegacy = (timelineObjects: unknown[]) => {
  const entries: TimelineEntry[] = [];
  for (const object of timelineObjects) {
    const placeVisit = dig(object, "placeVisit");
    const activitySegment = dig(object, "activitySegment");
    const entry = isRecord(placeVisit)
      ? parseLegacyPlaceVisit(placeVisit)
      : isRecord(activitySegment)
        ? parseLegacyActivitySegment(activitySegment)
        : undefined;
    if (entry) {
      entries.push(entry);
    }
  }
  return entries;
};

export const detectFormat = (json: unknown): TimelineFormat | undefined => {
  if (Array.isArray(json)) {
    return "ondevice-ios";
  }
  if (Array.isArray(dig(json, "semanticSegments"))) {
    return "ondevice-android";
  }
  if (Array.isArray(dig(json, "timelineObjects"))) {
    return "legacy";
  }
  return undefined;
};

export type ParseResult = { entries: TimelineEntry[]; format: TimelineFormat };

/**
 * タイムラインのエクスポート JSON を共通の形式に変換する
 *
 * 対応形式:
 *
 * - 端末上のタイムライン (Android の「タイムライン データをエクスポート」で得られる `semanticSegments`)
 * - 端末上のタイムライン (iOS のエクスポートで得られるセグメントの配列)
 * - 旧 Google Takeout の「Semantic Location History」の月別ファイル (`timelineObjects`)
 */
export const parseTimeline = (json: unknown): ParseResult => {
  const format = detectFormat(json);
  if (format === "legacy") {
    return { entries: parseLegacy(dig(json, "timelineObjects") as unknown[]), format };
  }
  if (format === "ondevice-android" || format === "ondevice-ios") {
    const segments = (
      format === "ondevice-ios" ? json : dig(json, "semanticSegments")
    ) as unknown[];
    return { entries: segments.flatMap((segment) => parseSemanticSegment(segment)), format };
  }
  throw new UnsupportedFormatError(
    "対応していない形式です。タイムラインのエクスポート (Timeline.json) か、Takeout の Semantic Location History の JSON を選んでください。",
  );
};

const entryKey = (entry: TimelineEntry) => `${entry.kind}:${entry.start}:${entry.end}`;

/** 複数ファイルを読み込んだときに重複を取り除き、開始時刻順に並べる */
export const mergeEntries = (...lists: TimelineEntry[][]) => {
  const unique = new Map<string, TimelineEntry>();
  for (const list of lists) {
    for (const entry of list) {
      unique.set(entryKey(entry), entry);
    }
  }
  return [...unique.values()].toSorted((a, b) => a.start - b.start || a.end - b.end);
};
