import { endOfDateKey, startOfDateKey } from "#/lib/date";

import type { DateRange } from "#/lib/timeline/stats";
import type { RawRecord, RecordGroup } from "#/lib/timeline/types";

export const DEFAULT_EXCLUDED_KEYS = ["rawSignals.wifiScan"];

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const filterRecords = (records: RawRecord[], range: DateRange) => {
  const from = startOfDateKey(range.from);
  const to = endOfDateKey(range.to);
  return records.filter((record) => record.start < to && record.end >= from);
};

export const collectKeyPaths = (records: RawRecord[]) => {
  const paths = new Set<string>();
  const walk = (value: unknown, prefix: string) => {
    if (Array.isArray(value)) {
      for (const item of value) {
        walk(item, prefix);
      }
      return;
    }
    if (isObject(value)) {
      for (const [key, child] of Object.entries(value)) {
        const path = `${prefix}.${key}`;
        paths.add(path);
        walk(child, path);
      }
    }
  };
  for (const record of records) {
    paths.add(record.group);
    walk(record.data, record.group);
  }
  return [...paths].toSorted();
};

const omitKeys = (value: unknown, prefix: string, excluded: ReadonlySet<string>): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) => omitKeys(item, prefix, excluded));
  }
  if (!isObject(value)) {
    return value;
  }
  const result: JsonObject = {};
  for (const [key, child] of Object.entries(value)) {
    const path = `${prefix}.${key}`;
    if (!excluded.has(path)) {
      result[key] = omitKeys(child, path, excluded);
    }
  }
  return result;
};

export const buildRawExport = (records: RawRecord[], excluded: ReadonlySet<string>) => {
  const groups = new Map<RecordGroup, unknown[]>();
  for (const record of records) {
    if (excluded.has(record.group)) {
      continue;
    }
    const list = groups.get(record.group) ?? [];
    list.push(excluded.size > 0 ? omitKeys(record.data, record.group, excluded) : record.data);
    groups.set(record.group, list);
  }
  const rootRecords = groups.get("root");
  if (rootRecords && groups.size === 1) {
    return rootRecords;
  }
  return Object.fromEntries(groups);
};

export const renderRawExport = (value: unknown, pretty: boolean) =>
  JSON.stringify(value, null, pretty ? 2 : undefined);
