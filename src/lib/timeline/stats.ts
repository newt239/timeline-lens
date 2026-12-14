import { rangeBounds, toPeriodKey } from "#/lib/date";

import type { Granularity } from "#/lib/date";
import type { LatLng } from "#/lib/geo";
import type { SemanticType, TimelineEntry } from "#/lib/timeline/types";

type ActivityTotals = { count: number; distanceMeters: number; durationMs: number };

export type PeriodStats = {
  key: string;
  visitCount: number;
  stayMs: number;
  moveMs: number;
  distanceMeters: number;
  byActivity: Record<string, ActivityTotals>;
};

export type PlaceStats = {
  key: string;
  location: LatLng;
  name?: string;
  address?: string;
  semanticType: SemanticType;
  visitCount: number;
  stayMs: number;
};

const emptyPeriod = (key: string): PeriodStats => ({
  byActivity: {},
  distanceMeters: 0,
  key,
  moveMs: 0,
  stayMs: 0,
  visitCount: 0,
});

const aggregate = (entries: TimelineEntry[], keyOf: (start: number) => string) => {
  const periods = new Map<string, PeriodStats>();
  for (const entry of entries) {
    if (entry.kind === "path") {
      continue;
    }
    const key = keyOf(entry.start);
    const period = periods.get(key) ?? emptyPeriod(key);
    periods.set(key, period);
    const duration = Math.max(0, entry.end - entry.start);
    if (entry.kind === "visit") {
      period.visitCount += 1;
      period.stayMs += duration;
    } else {
      period.moveMs += duration;
      period.distanceMeters += entry.distanceMeters;
      const totals = (period.byActivity[entry.activityType] ??= {
        count: 0,
        distanceMeters: 0,
        durationMs: 0,
      });
      totals.count += 1;
      totals.distanceMeters += entry.distanceMeters;
      totals.durationMs += duration;
    }
  }
  return periods;
};

export const aggregateByPeriod = (entries: TimelineEntry[], granularity: Granularity) =>
  [...aggregate(entries, (start) => toPeriodKey(start, granularity)).values()].toSorted((a, b) =>
    a.key.localeCompare(b.key),
  );

export const summarize = (entries: TimelineEntry[]) =>
  aggregate(entries, () => "total").get("total") ?? emptyPeriod("total");

export const rankActivities = (byActivity: Record<string, ActivityTotals>) =>
  Object.entries(byActivity).toSorted(([, a], [, b]) => b.distanceMeters - a.distanceMeters);

export type DayStats = { key: string; period: PeriodStats; places: PlaceStats[] };

const sortPlaces = (places: Iterable<PlaceStats>) =>
  [...places].toSorted((a, b) => b.stayMs - a.stayMs || b.visitCount - a.visitCount);

const mergePeriod = (target: PeriodStats, source: PeriodStats) => {
  target.visitCount += source.visitCount;
  target.stayMs += source.stayMs;
  target.moveMs += source.moveMs;
  target.distanceMeters += source.distanceMeters;
  for (const [type, totals] of Object.entries(source.byActivity)) {
    const merged = (target.byActivity[type] ??= { count: 0, distanceMeters: 0, durationMs: 0 });
    merged.count += totals.count;
    merged.distanceMeters += totals.distanceMeters;
    merged.durationMs += totals.durationMs;
  }
};

const mergePlace = (places: Map<string, PlaceStats>, source: PlaceStats) => {
  const place = places.get(source.key) ?? {
    key: source.key,
    location: source.location,
    semanticType: source.semanticType,
    stayMs: 0,
    visitCount: 0,
  };
  place.visitCount += source.visitCount;
  place.stayMs += source.stayMs;
  if (source.name) {
    place.name = source.name;
  }
  if (source.address) {
    place.address = source.address;
  }
  if (source.semanticType !== "OTHER") {
    place.semanticType = source.semanticType;
  }
  places.set(source.key, place);
};

export const aggregateDays = (days: DayStats[], granularity: Granularity) => {
  const periods = new Map<string, PeriodStats>();
  for (const day of days) {
    const key = toPeriodKey(rangeBounds({ from: day.key, to: day.key }).start, granularity);
    const period = periods.get(key) ?? emptyPeriod(key);
    periods.set(key, period);
    mergePeriod(period, day.period);
  }
  return [...periods.values()].toSorted((a, b) => a.key.localeCompare(b.key));
};

export const summarizeDays = (days: DayStats[]) => {
  const total = emptyPeriod("total");
  for (const day of days) {
    mergePeriod(total, day.period);
  }
  return total;
};

export const rankDayPlaces = (days: DayStats[]) => {
  const places = new Map<string, PlaceStats>();
  for (const day of days) {
    for (const place of day.places) {
      mergePlace(places, place);
    }
  }
  return sortPlaces(places.values());
};

export const rankPlaces = (entries: TimelineEntry[]) => {
  const places = new Map<string, PlaceStats>();
  for (const entry of entries) {
    if (entry.kind !== "visit") {
      continue;
    }
    const key =
      entry.placeId ?? `${entry.location.lat.toFixed(4)},${entry.location.lng.toFixed(4)}`;
    const place = places.get(key) ?? {
      key,
      location: entry.location,
      semanticType: entry.semanticType,
      stayMs: 0,
      visitCount: 0,
    };
    place.visitCount += 1;
    place.stayMs += Math.max(0, entry.end - entry.start);
    if (entry.name) {
      place.name = entry.name;
    }
    if (entry.address) {
      place.address = entry.address;
    }
    if (entry.semanticType !== "OTHER") {
      place.semanticType = entry.semanticType;
    }
    places.set(key, place);
  }
  return sortPlaces(places.values());
};

export const buildDays = (entries: TimelineEntry[]): DayStats[] => {
  const byDay = new Map<string, TimelineEntry[]>();
  for (const entry of entries) {
    if (entry.kind !== "path") {
      const key = toPeriodKey(entry.start, "day");
      const list = byDay.get(key) ?? [];
      list.push(entry);
      byDay.set(key, list);
    }
  }
  return [...byDay.entries()]
    .map(([key, dayEntries]) => ({
      key,
      period: { ...summarize(dayEntries), key },
      places: rankPlaces(dayEntries),
    }))
    .toSorted((a, b) => a.key.localeCompare(b.key));
};
