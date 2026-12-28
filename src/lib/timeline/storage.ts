import { loadAreaLocator } from "#/lib/area/load";
import { rangeBounds, toDateKey } from "#/lib/date";
import { prepareDataset } from "#/lib/timeline/dataset";
import { parseRecords } from "#/lib/timeline/parse";

import type { DateRange } from "#/lib/date";
import type { ParsedDataset, PreparedDataset } from "#/lib/timeline/dataset";
import type { HomeZone } from "#/lib/timeline/home-zone";
import type { PlaceShift } from "#/lib/timeline/place-shift";
import type { DayStats } from "#/lib/timeline/stats";
import type { RawRecord, TimelineEntry, TrackPath } from "#/lib/timeline/types";

const ENTRY_STORES = {
  activity: "activities",
  path: "paths",
  visit: "visits",
} as const satisfies Record<TimelineEntry["kind"], string>;

const RANGED_STORES = [...Object.values(ENTRY_STORES), "records"];
const ALL_STORES = [...RANGED_STORES, "days", "meta"];

const DATASET_VERSION = 11;
const HOME_ZONES_SINCE_VERSION = 9;

const SAVE_BATCH_SIZE = 5000;

type DatasetMeta = {
  fullRange: DateRange;
  homeZones?: HomeZone[];
  maxRecordSpanMs: number;
  placeShifts?: PlaceShift[];
  version?: number;
};

type Query<T> = (range: DateRange) => PromiseLike<T | null>;

export type DatasetSource = {
  fullRange: DateRange;
  homeZones: HomeZone[];
  placeShifts: PlaceShift[];
  entries: Query<TimelineEntry[]>;
  records: Query<RawRecord[]>;
  days: Query<DayStats[]>;
};

const isAvailable = () => typeof indexedDB !== "undefined";

const openDatabase = async () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("timeline-lens", 3);
    request.addEventListener("upgradeneeded", () => {
      const database = request.result;
      if (database.objectStoreNames.contains("datasets")) {
        database.deleteObjectStore("datasets");
      }
      if (!database.objectStoreNames.contains("days")) {
        database.createObjectStore("days", { keyPath: "key" });
      }
      for (const name of RANGED_STORES) {
        if (!database.objectStoreNames.contains(name)) {
          database.createObjectStore(name, { autoIncrement: true }).createIndex("start", "start");
        }
      }
      if (!database.objectStoreNames.contains("meta")) {
        database.createObjectStore("meta");
      }
    });
    request.addEventListener("success", () => {
      resolve(request.result);
    });
    request.addEventListener("error", () => {
      reject(request.error ?? new Error("IndexedDB を開けませんでした。"));
    });
  });

const runTransaction = async <T>(
  stores: string[],
  mode: IDBTransactionMode,
  action: (transaction: IDBTransaction) => () => T,
) => {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(stores, mode, { durability: "relaxed" });
      const result = action(transaction);
      const fail = () => {
        reject(transaction.error ?? new Error("IndexedDB の操作に失敗しました。"));
      };
      transaction.addEventListener("complete", () => {
        resolve(result());
      });
      transaction.addEventListener("error", fail);
      transaction.addEventListener("abort", fail);
    });
  } finally {
    database.close();
  }
};

const clearStores = (transaction: IDBTransaction) => {
  for (const name of ALL_STORES) {
    transaction.objectStore(name).clear();
  }
  return () => {};
};

const datasetRange = (entries: TimelineEntry[]): DateRange => {
  let first = Number.POSITIVE_INFINITY;
  let last = Number.NEGATIVE_INFINITY;
  for (const entry of entries) {
    first = Math.min(first, entry.start);
    last = Math.max(last, entry.start);
  }
  const now = Date.now();
  return {
    from: toDateKey(Number.isFinite(first) ? first : now),
    to: toDateKey(Number.isFinite(last) ? last : now),
  };
};

export const saveDataset = async (
  { entries, records, days, homeZones, placeShifts }: PreparedDataset,
  onProgress: (ratio: number) => void = () => {},
) => {
  const meta: DatasetMeta = {
    fullRange: datasetRange(entries),
    homeZones,
    maxRecordSpanMs: records.reduce((max, record) => Math.max(max, record.end - record.start), 0),
    placeShifts,
    version: DATASET_VERSION,
  };
  await runTransaction(ALL_STORES, "readwrite", clearStores);
  const items: [store: string, value: unknown][] = [
    ...entries.map((entry): [string, unknown] => [ENTRY_STORES[entry.kind], entry]),
    ...records.map((record): [string, unknown] => ["records", record]),
    ...days.map((day): [string, unknown] => ["days", day]),
  ];
  for (let start = 0; start < items.length; start += SAVE_BATCH_SIZE) {
    const batch = items.slice(start, start + SAVE_BATCH_SIZE);
    await runTransaction(ALL_STORES, "readwrite", (transaction) => {
      for (const [store, value] of batch) {
        transaction.objectStore(store).add(value);
      }
      return () => {};
    });
    onProgress((start + batch.length) / items.length);
  }
  await runTransaction(["meta"], "readwrite", (transaction) => {
    transaction.objectStore("meta").put(meta, "dataset");
    return () => {};
  });
};

export const clearStoredDataset = async () => {
  if (isAvailable()) {
    await runTransaction(ALL_STORES, "readwrite", clearStores);
  }
};

const byStart = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  a.start - b.start || a.end - b.end;

const cachedQuery = <T>(query: (range: DateRange) => Promise<T>): Query<T> => {
  const cache = new Map<string, PromiseLike<T | null>>();
  return (range) => {
    const key = `${range.from}/${range.to}`;
    const cached = cache.get(key);
    if (cached) {
      return cached;
    }
    const promise = query(range).catch(() => null);
    cache.set(key, promise);
    if (cache.size > 4) {
      cache.delete(cache.keys().next().value ?? key);
    }
    return promise;
  };
};

const inRange = (start: number, { from, to }: DateRange) => {
  const bounds = rangeBounds({ from, to });
  return start >= bounds.start && start < bounds.end;
};

const lastActivityEnd = (entries: TimelineEntry[]) =>
  entries.reduce(
    (latest, entry) => (entry.kind === "activity" ? Math.max(latest, entry.end) : latest),
    Number.NEGATIVE_INFINITY,
  );

const trimPaths = (entries: TimelineEntry[], until: number) =>
  entries.flatMap((entry): TrackPath[] => {
    if (entry.kind !== "path") {
      return [];
    }
    const kept = entry.times.flatMap((time, index) => {
      const point = entry.points[index];
      return point && time <= until ? [{ point, time }] : [];
    });
    return kept.length > 0
      ? [
          {
            ...entry,
            end: Math.min(entry.end, until),
            points: kept.map(({ point }) => point),
            times: kept.map(({ time }) => time),
          },
        ]
      : [];
  });

export const memorySource = ({
  entries,
  records,
  days,
  homeZones,
  placeShifts,
}: PreparedDataset): DatasetSource => ({
  days: cachedQuery(async ({ from, to }) => days.filter((day) => day.key >= from && day.key <= to)),
  entries: cachedQuery(async (range) => {
    const { end } = rangeBounds(range);
    const selected = entries.filter((entry) => inRange(entry.start, range));
    const until = lastActivityEnd(selected);
    const following = entries.filter((entry) => entry.start >= end && entry.start <= until);
    return [...selected, ...trimPaths(following, until)];
  }),
  fullRange: datasetRange(entries),
  homeZones,
  placeShifts,
  records: cachedQuery(async (range) => {
    const { start, end } = rangeBounds(range);
    return records.filter((record) => record.start < end && record.end >= start);
  }),
});

const readMeta = async () =>
  runTransaction(["meta"], "readonly", (transaction) => {
    const request = transaction.objectStore("meta").get("dataset") as IDBRequest<
      DatasetMeta | undefined
    >;
    return () => request.result;
  });

const readRanged = async <T extends { start: number }>(
  stores: string[],
  start: number,
  end: number,
) =>
  runTransaction(stores, "readonly", (transaction) => {
    const requests = stores.map(
      (name) =>
        transaction
          .objectStore(name)
          .index("start")
          .getAll(IDBKeyRange.bound(start, end, false, true)) as IDBRequest<T[]>,
    );
    return () => requests.flatMap((request) => request.result);
  });

export const migrateStoredDataset = async () => {
  const meta = await readMeta();
  if (!meta || meta.version === DATASET_VERSION) {
    return;
  }
  const records = (await readRanged<RawRecord>(["records"], -Infinity, Infinity)).toSorted(byStart);
  const parsedEntries = parseRecords(records);
  const parsed: ParsedDataset = {
    entries:
      parsedEntries.length > 0
        ? parsedEntries
        : (
            await readRanged<TimelineEntry>(Object.values(ENTRY_STORES), -Infinity, Infinity)
          ).toSorted(byStart),
    records,
  };
  const prepared = prepareDataset(parsed, (await loadAreaLocator()) ?? undefined);
  const kept = (meta.version ?? 0) >= HOME_ZONES_SINCE_VERSION ? (meta.homeZones ?? []) : [];
  const added = prepared.homeZones.filter(
    ({ radiusMeters }) => !kept.some((zone) => zone.radiusMeters === radiusMeters),
  );
  await saveDataset({ ...prepared, homeZones: [...kept, ...added] });
};

export const loadStoredSource = async (migrate: () => Promise<void>) => {
  if (!isAvailable()) {
    return;
  }
  let meta = await readMeta();
  if (meta && meta.version !== DATASET_VERSION) {
    await migrate();
    meta = await readMeta();
  }
  if (!meta) {
    return;
  }
  const { maxRecordSpanMs } = meta;
  return {
    days: cachedQuery(async ({ from, to }) =>
      runTransaction(["days"], "readonly", (transaction) => {
        const request = transaction
          .objectStore("days")
          .getAll(IDBKeyRange.bound(from, to)) as IDBRequest<DayStats[]>;
        return () => request.result;
      }),
    ),
    entries: cachedQuery(async (range) => {
      const { start, end } = rangeBounds(range);
      const entries = await readRanged<TimelineEntry>(Object.values(ENTRY_STORES), start, end);
      const until = lastActivityEnd(entries);
      const following =
        until > end ? await readRanged<TimelineEntry>([ENTRY_STORES.path], end, until) : [];
      return [...entries, ...trimPaths(following, until)].toSorted(byStart);
    }),
    fullRange: meta.fullRange,
    homeZones: meta.homeZones ?? [],
    placeShifts: meta.placeShifts ?? [],
    records: cachedQuery(async (range) => {
      const { start, end } = rangeBounds(range);
      const records = await readRanged<RawRecord>(["records"], start - maxRecordSpanMs, end);
      return records.filter((record) => record.end >= start).toSorted(byStart);
    }),
  } satisfies DatasetSource;
};
