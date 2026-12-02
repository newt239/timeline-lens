import { haversineMeters, parseLatLng } from "#/lib/geo";

import type { LatLng } from "#/lib/geo";
import type {
  Activity,
  RawRecord,
  RecordGroup,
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
    const points: LatLng[] = [];
    const times: number[] = [];
    for (const item of timelinePath) {
      const point = parseLatLng(dig(item, "point"));
      const offsetMinutes = asNumber(dig(item, "durationMinutesOffsetFromStartTime"));
      const time =
        parseTime(dig(item, "time")) ??
        (offsetMinutes === undefined ? undefined : start + offsetMinutes * 60_000);
      if (point && time !== undefined) {
        points.push(point);
        times.push(time);
      }
    }
    if (points.length > 0) {
      entries.push({ end, kind: "path", points, start, times } satisfies TrackPath);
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

const parseLegacyObject = (object: unknown): TimelineEntry[] => {
  const placeVisit = dig(object, "placeVisit");
  const activitySegment = dig(object, "activitySegment");
  const entry = isRecord(placeVisit)
    ? parseLegacyPlaceVisit(placeVisit)
    : isRecord(activitySegment)
      ? parseLegacyActivitySegment(activitySegment)
      : undefined;
  return entry ? [entry] : [];
};

export const FORMAT_ARRAY_KEYS: Record<string, TimelineFormat> = {
  semanticSegments: "ondevice-android",
  timelineObjects: "legacy",
};

export const RECORD_GROUP_KEYS: Record<string, RecordGroup> = {
  rawSignals: "rawSignals",
  semanticSegments: "semanticSegments",
  timelineObjects: "timelineObjects",
};

const firstTime = (...values: unknown[]) => {
  for (const value of values) {
    const time = parseTime(value);
    if (time !== undefined) {
      return time;
    }
  }
  return;
};

const recordTimeSpan = (group: RecordGroup, data: unknown) => {
  if (group === "rawSignals") {
    const time = firstTime(
      dig(data, "position", "timestamp"),
      dig(data, "activityRecord", "timestamp"),
      dig(data, "wifiScan", "deliveryTime"),
    );
    return time === undefined ? undefined : { end: time, start: time };
  }
  if (group === "timelineObjects") {
    const segment = dig(data, "placeVisit") ?? dig(data, "activitySegment");
    const start = firstTime(
      dig(segment, "duration", "startTimestamp"),
      dig(segment, "duration", "startTimestampMs"),
    );
    const end = firstTime(
      dig(segment, "duration", "endTimestamp"),
      dig(segment, "duration", "endTimestampMs"),
    );
    return start === undefined || end === undefined ? undefined : { end, start };
  }
  const start = parseTime(dig(data, "startTime"));
  const end = parseTime(dig(data, "endTime"));
  return start === undefined || end === undefined ? undefined : { end, start };
};

export const toRawRecord = (group: RecordGroup, data: unknown): RawRecord | undefined => {
  const span = recordTimeSpan(group, data);
  return span ? { data, group, ...span } : undefined;
};

export type PositionFix = { point: LatLng; time: number };

const MAX_FIX_ACCURACY_METERS = 200;

const MAX_FIX_GAP_MS = 10 * 60_000;

export const parsePositionFix = (data: unknown): PositionFix | undefined => {
  const position = dig(data, "position");
  const point = parseLatLng(dig(position, "LatLng"));
  const time = parseTime(dig(position, "timestamp"));
  const accuracy = asNumber(dig(position, "accuracyMeters"));
  if (!point || time === undefined || (accuracy ?? 0) > MAX_FIX_ACCURACY_METERS) {
    return undefined;
  }
  return { point, time };
};

export const groupPositionFixes = (fixes: PositionFix[]): TrackPath[] => {
  const sorted = fixes.toSorted((a, b) => a.time - b.time);
  const paths: TrackPath[] = [];
  let current: PositionFix[] = [];
  const flush = () => {
    const first = current[0];
    const last = current.at(-1);
    if (first && last && current.length > 1) {
      paths.push({
        end: last.time,
        kind: "path",
        points: current.map((fix) => fix.point),
        start: first.time,
        times: current.map((fix) => fix.time),
      });
    }
    current = [];
  };
  for (const fix of sorted) {
    const previous = current.at(-1);
    if (previous && fix.time - previous.time > MAX_FIX_GAP_MS) {
      flush();
    }
    if (!previous || previous.time !== fix.time) {
      current.push(fix);
    }
  }
  flush();
  return paths;
};

export const parseElement = (format: TimelineFormat, element: unknown) =>
  format === "legacy" ? parseLegacyObject(element) : parseSemanticSegment(element);

export const UNSUPPORTED_FORMAT_MESSAGE =
  "対応していない形式です。タイムラインのエクスポート (Timeline.json) か、Takeout の Semantic Location History の JSON を選んでください。";

export const EMPTY_FILE_MESSAGE =
  "ファイルが空です (0 バイト)。保存やダウンロードが途中で止まった可能性があるので、もう一度エクスポートしてください。";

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

export const parseTimeline = (json: unknown): ParseResult => {
  const format = detectFormat(json);
  if (!format) {
    throw new UnsupportedFormatError(UNSUPPORTED_FORMAT_MESSAGE);
  }
  const elements = (
    format === "ondevice-ios"
      ? json
      : dig(json, format === "legacy" ? "timelineObjects" : "semanticSegments")
  ) as unknown[];
  return { entries: elements.flatMap((element) => parseElement(format, element)), format };
};

const entryKey = (entry: TimelineEntry) => `${entry.kind}:${entry.start}:${entry.end}`;

export const mergeEntries = (...lists: TimelineEntry[][]) => {
  const unique = new Map<string, TimelineEntry>();
  for (const list of lists) {
    for (const entry of list) {
      unique.set(entryKey(entry), entry);
    }
  }
  return [...unique.values()].toSorted((a, b) => a.start - b.start || a.end - b.end);
};
