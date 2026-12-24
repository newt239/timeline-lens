import { haversineMeters, parseLatLng } from "#/lib/geo";

import type { LatLng } from "#/lib/geo";
import type {
  Activity,
  RawRecord,
  RecordGroup,
  SemanticType,
  TimelineEntry,
  TrackPath,
  Visit,
} from "#/lib/timeline/types";

type TimelineFormat = "legacy" | "ondevice-android" | "ondevice-ios";

type TimeSpan = { start: number; end: number };

type PositionFix = { point: LatLng; time: number };

export const isRecord = (value: unknown): value is Record<string, unknown> =>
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

const parseSpan = (start: unknown, end: unknown): TimeSpan | undefined => {
  const startTime = parseTime(start);
  const endTime = parseTime(end);
  return startTime === undefined || endTime === undefined
    ? undefined
    : { end: endTime, start: startTime };
};

const legacySpan = (segment: unknown) =>
  parseSpan(
    dig(segment, "duration", "startTimestamp") ?? dig(segment, "duration", "startTimestampMs"),
    dig(segment, "duration", "endTimestamp") ?? dig(segment, "duration", "endTimestampMs"),
  );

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

const parseSemanticSegment = (segment: unknown): TimelineEntry[] => {
  const span = parseSpan(dig(segment, "startTime"), dig(segment, "endTime"));
  if (!span) {
    return [];
  }
  const entries: TimelineEntry[] = [];

  const candidate = dig(segment, "visit", "topCandidate");
  const location = parseLatLng(dig(candidate, "placeLocation"));
  if (location) {
    const visit: Visit = {
      ...span,
      kind: "visit",
      location,
      semanticType: normalizeSemanticType(dig(candidate, "semanticType")),
    };
    const placeId = asString(dig(candidate, "placeId")) ?? asString(dig(candidate, "placeID"));
    if (placeId) {
      visit.placeId = placeId;
    }
    entries.push(visit);
  }

  const activity = dig(segment, "activity");
  const from = parseLatLng(dig(activity, "start"));
  const to = parseLatLng(dig(activity, "end"));
  if (from && to) {
    entries.push({
      ...span,
      activityType: normalizeActivityType(dig(activity, "topCandidate", "type")),
      distanceMeters: asNumber(dig(activity, "distanceMeters")) ?? haversineMeters(from, to),
      from,
      kind: "activity",
      path: [],
      to,
    } satisfies Activity);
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
        (offsetMinutes === undefined ? undefined : span.start + offsetMinutes * 60_000);
      if (point && time !== undefined) {
        points.push(point);
        times.push(time);
      }
    }
    if (points.length > 0) {
      entries.push({ ...span, kind: "path", points, times } satisfies TrackPath);
    }
  }

  return entries;
};

const legacyVisitLocation = (placeVisit: Record<string, unknown>) =>
  parseLatLng(placeVisit.location) ??
  parseLatLng({ latitudeE7: placeVisit.centerLatE7, longitudeE7: placeVisit.centerLngE7 });

const parseLegacyPlaceVisit = (placeVisit: Record<string, unknown>): Visit | undefined => {
  const span = legacySpan(placeVisit);
  const place = placeVisit.location;
  const location = legacyVisitLocation(placeVisit);
  if (!span || !location) {
    return undefined;
  }
  const visit: Visit = {
    ...span,
    kind: "visit",
    location,
    semanticType: normalizeSemanticType(dig(place, "semanticType")),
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

const parseLegacyActivitySegment = (segment: Record<string, unknown>): Activity | undefined => {
  const span = legacySpan(segment);
  const from = parseLatLng(segment.startLocation);
  const to = parseLatLng(segment.endLocation);
  if (!span || !from || !to) {
    return undefined;
  }
  const rawPath =
    dig(segment, "waypointPath", "waypoints") ?? dig(segment, "simplifiedRawPath", "points");
  const path = Array.isArray(rawPath)
    ? rawPath.map((point) => parseLatLng(point)).filter((point) => point !== undefined)
    : [];
  const points = path.length > 1 ? [from, ...path, to] : [from, to];
  return {
    ...span,
    activityType: normalizeActivityType(segment.activityType),
    distanceMeters:
      asNumber(segment.distance) ??
      asNumber(dig(segment, "waypointPath", "distanceMeters")) ??
      points
        .slice(1)
        .reduce((sum, point, index) => sum + haversineMeters(points[index]!, point), 0),
    from,
    kind: "activity",
    path,
    to,
  };
};

const parseLegacyObject = (object: unknown) => {
  const placeVisit = dig(object, "placeVisit");
  const activitySegment = dig(object, "activitySegment");
  const entry = isRecord(placeVisit)
    ? parseLegacyPlaceVisit(placeVisit)
    : isRecord(activitySegment)
      ? parseLegacyActivitySegment(activitySegment)
      : undefined;
  return entry ? [entry] : [];
};

const recordSpan = (group: RecordGroup, data: unknown) => {
  if (group === "rawSignals") {
    const time = parseTime(
      dig(data, "position", "timestamp") ??
        dig(data, "activityRecord", "timestamp") ??
        dig(data, "wifiScan", "deliveryTime"),
    );
    return time === undefined ? undefined : { end: time, start: time };
  }
  if (group === "timelineObjects") {
    return legacySpan(dig(data, "placeVisit") ?? dig(data, "activitySegment"));
  }
  return parseSpan(dig(data, "startTime"), dig(data, "endTime"));
};

const definedPoints = (...points: (LatLng | undefined)[]) =>
  points.filter((point) => point !== undefined);

const pathEndpoints = (path: unknown) =>
  Array.isArray(path)
    ? definedPoints(parseLatLng(dig(path[0], "point")), parseLatLng(dig(path.at(-1), "point")))
    : [];

export const rawRecordPlaces = ({ data, group }: RawRecord): LatLng[] => {
  if (group === "timelineObjects") {
    const placeVisit = dig(data, "placeVisit");
    if (isRecord(placeVisit)) {
      return definedPoints(legacyVisitLocation(placeVisit));
    }
    return definedPoints(
      parseLatLng(dig(data, "activitySegment", "startLocation")),
      parseLatLng(dig(data, "activitySegment", "endLocation")),
    );
  }
  if (group === "semanticSegments" || group === "root") {
    return [
      ...definedPoints(
        parseLatLng(dig(data, "visit", "topCandidate", "placeLocation")),
        parseLatLng(dig(data, "activity", "start")),
        parseLatLng(dig(data, "activity", "end")),
      ),
      ...pathEndpoints(dig(data, "timelinePath")),
    ];
  }
  return [];
};

const parsePositionFix = (data: unknown): PositionFix | undefined => {
  const position = dig(data, "position");
  const point = parseLatLng(dig(position, "LatLng"));
  const time = parseTime(dig(position, "timestamp"));
  if (!point || time === undefined || (asNumber(dig(position, "accuracyMeters")) ?? 0) > 200) {
    return undefined;
  }
  return { point, time };
};

const groupPositionFixes = (fixes: PositionFix[]) => {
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
  for (const fix of fixes.toSorted((a, b) => a.time - b.time)) {
    const previous = current.at(-1);
    if (previous && fix.time - previous.time > 10 * 60_000) {
      flush();
    }
    if (!previous || previous.time !== fix.time) {
      current.push(fix);
    }
  }
  flush();
  return paths;
};

const ARRAY_GROUPS: Record<string, { group: RecordGroup; format?: TimelineFormat }> = {
  rawSignals: { group: "rawSignals" },
  semanticSegments: { format: "ondevice-android", group: "semanticSegments" },
  timelineObjects: { format: "legacy", group: "timelineObjects" },
};

export const dedupeEntries = (entries: TimelineEntry[]) =>
  [
    ...new Map(
      entries.map((entry) => [`${entry.kind}:${entry.start}:${entry.end}`, entry]),
    ).values(),
  ].toSorted((a, b) => a.start - b.start || a.end - b.end);

export const parseRecords = (records: RawRecord[]): TimelineEntry[] => {
  const fixes = records
    .filter(({ group }) => group === "rawSignals")
    .map(({ data }) => parsePositionFix(data))
    .filter((fix) => fix !== undefined);
  return dedupeEntries([
    ...records.flatMap(({ data, group }) => {
      if (group === "rawSignals") {
        return [];
      }
      return group === "timelineObjects" ? parseLegacyObject(data) : parseSemanticSegment(data);
    }),
    ...groupPositionFixes(fixes),
  ]);
};

export const createTimelineExtractor = () => {
  const entries: TimelineEntry[] = [];
  const records: RawRecord[] = [];
  const fixes: PositionFix[] = [];
  let format: TimelineFormat | undefined;
  let group: RecordGroup | undefined;
  let groupFormat: TimelineFormat | undefined;
  let depth = 0;
  let inString = false;
  let escaped = false;
  let keyParts: string[] | undefined;
  let lastKey = "";
  let arrayDepth: number | undefined;
  let elementParts: string[] | undefined;

  const finishElement = (last: string) => {
    if (!elementParts || !group) {
      return;
    }
    elementParts.push(last);
    const data: unknown = JSON.parse(elementParts.join(""));
    elementParts = undefined;
    if (groupFormat) {
      entries.push(
        ...(groupFormat === "legacy" ? parseLegacyObject(data) : parseSemanticSegment(data)),
      );
    }
    if (group === "rawSignals") {
      const fix = parsePositionFix(data);
      if (fix) {
        fixes.push(fix);
      }
    }
    const span = recordSpan(group, data);
    if (span) {
      records.push({ data, group, ...span });
    }
  };

  const write = (chunk: string) => {
    let captureStart = elementParts ? 0 : -1;
    let keyStart = keyParts ? 0 : -1;
    for (let index = 0; index < chunk.length; index++) {
      const char = chunk[index];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (char === "\\") {
          escaped = true;
        } else if (char === '"') {
          inString = false;
          if (keyParts) {
            keyParts.push(chunk.slice(keyStart, index));
            lastKey = keyParts.join("");
            keyParts = undefined;
            keyStart = -1;
          }
        }
        continue;
      }
      if (char === '"') {
        inString = true;
        if (depth === 1 && arrayDepth === undefined) {
          keyParts = [];
          keyStart = index + 1;
        }
      } else if (char === "{" || char === "[") {
        if (depth === 0 && char === "[") {
          format = "ondevice-ios";
          group = "root";
          groupFormat = format;
          arrayDepth = 1;
        } else if (depth === 1 && char === "[" && arrayDepth === undefined) {
          const detected = ARRAY_GROUPS[lastKey];
          if (detected) {
            format = detected.format ?? format;
            group = detected.group;
            groupFormat = detected.format;
            arrayDepth = 2;
          }
        } else if (arrayDepth !== undefined && depth === arrayDepth) {
          elementParts = [];
          captureStart = index;
        }
        depth += 1;
      } else if (char === "}" || char === "]") {
        depth -= 1;
        if (arrayDepth !== undefined && depth === arrayDepth && elementParts) {
          finishElement(chunk.slice(captureStart, index + 1));
          captureStart = -1;
        } else if (arrayDepth !== undefined && depth === arrayDepth - 1) {
          arrayDepth = undefined;
          group = undefined;
          groupFormat = undefined;
        }
      }
    }
    if (elementParts && captureStart >= 0) {
      elementParts.push(chunk.slice(captureStart));
    }
    if (keyParts && keyStart >= 0) {
      keyParts.push(chunk.slice(keyStart));
    }
  };

  const end = () => {
    if (depth !== 0 || inString) {
      throw new SyntaxError("JSON が途中で終わっています。");
    }
    return { entries: [...entries, ...groupPositionFixes(fixes)], format, records };
  };

  return { end, write };
};
