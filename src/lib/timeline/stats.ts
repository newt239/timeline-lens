import { toPeriodKey } from "#/lib/date";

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
  return [...places.values()].toSorted(
    (a, b) => b.stayMs - a.stayMs || b.visitCount - a.visitCount,
  );
};
