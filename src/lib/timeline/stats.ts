import { endOfDateKey, startOfDateKey, toPeriodKey } from "#/lib/date";

import type { Granularity } from "#/lib/date";
import type { LatLng } from "#/lib/geo";
import type { SemanticType, TimelineEntry, Visit } from "#/lib/timeline/types";

export type DateRange = { from: string; to: string };

export type ActivityTotals = { count: number; distanceMeters: number; durationMs: number };

export type PeriodStats = {
  key: string;
  visitCount: number;
  uniquePlaceCount: number;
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
  /** 滞在時間の長い順につけた匿名の番号 (P1, P2, ...) */
  alias: string;
};

/** 同じ場所とみなすキー。placeId がなければ座標を約 10m 単位に丸めて使う */
export const placeKey = (visit: Visit) =>
  visit.placeId ?? `${visit.location.lat.toFixed(4)},${visit.location.lng.toFixed(4)}`;

export const filterByRange = (entries: TimelineEntry[], range: DateRange) => {
  const from = startOfDateKey(range.from);
  const to = endOfDateKey(range.to);
  return entries.filter((entry) => entry.start >= from && entry.start < to);
};

const emptyPeriod = (key: string): PeriodStats => ({
  byActivity: {},
  distanceMeters: 0,
  key,
  moveMs: 0,
  stayMs: 0,
  uniquePlaceCount: 0,
  visitCount: 0,
});

/** 開始時刻の属する期間ごとに集計する。日付をまたぐ滞在・移動は開始日に計上する */
export const aggregateByPeriod = (entries: TimelineEntry[], granularity: Granularity) => {
  const periods = new Map<string, PeriodStats>();
  const places = new Map<string, Set<string>>();
  for (const entry of entries) {
    if (entry.kind === "path") {
      continue;
    }
    const key = toPeriodKey(entry.start, granularity);
    let period = periods.get(key);
    if (!period) {
      period = emptyPeriod(key);
      periods.set(key, period);
      places.set(key, new Set());
    }
    const duration = Math.max(0, entry.end - entry.start);
    if (entry.kind === "visit") {
      period.visitCount += 1;
      period.stayMs += duration;
      places.get(key)?.add(placeKey(entry));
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
  for (const [key, period] of periods) {
    period.uniquePlaceCount = places.get(key)?.size ?? 0;
  }
  return [...periods.values()].toSorted((a, b) => a.key.localeCompare(b.key));
};

export const summarize = (periods: PeriodStats[]) => {
  const total = emptyPeriod("total");
  for (const period of periods) {
    total.visitCount += period.visitCount;
    total.stayMs += period.stayMs;
    total.moveMs += period.moveMs;
    total.distanceMeters += period.distanceMeters;
    for (const [type, totals] of Object.entries(period.byActivity)) {
      const sum = (total.byActivity[type] ??= { count: 0, distanceMeters: 0, durationMs: 0 });
      sum.count += totals.count;
      sum.distanceMeters += totals.distanceMeters;
      sum.durationMs += totals.durationMs;
    }
  }
  return total;
};

/** 訪問した場所を滞在時間の長い順に並べ、匿名の番号を振る */
export const rankPlaces = (entries: TimelineEntry[]): PlaceStats[] => {
  const places = new Map<string, Omit<PlaceStats, "alias">>();
  for (const entry of entries) {
    if (entry.kind !== "visit") {
      continue;
    }
    const key = placeKey(entry);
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
  return [...places.values()]
    .toSorted((a, b) => b.stayMs - a.stayMs || b.visitCount - a.visitCount)
    .map((place, index) => ({ ...place, alias: `P${index + 1}` }));
};

/** 期間内で最も多く使った移動手段 (距離ベース) */
export const mainActivity = (byActivity: Record<string, ActivityTotals>) =>
  Object.entries(byActivity).toSorted(
    ([, a], [, b]) => b.distanceMeters - a.distanceMeters,
  )[0]?.[0];
