import { rangeBounds, toDateKey } from "#/lib/date";

import type { DateRange } from "#/lib/date";
import type { RawRecord, TimelineEntry } from "#/lib/timeline/types";

const ENTRY_STORES = {
  activity: "activities",
  path: "paths",
  visit: "visits",
} as const satisfies Record<TimelineEntry["kind"], string>;

const DATA_STORES = [...Object.values(ENTRY_STORES), "records"];
const ALL_STORES = [...DATA_STORES, "meta"];

export type StoredDataset = { entries: TimelineEntry[]; records: RawRecord[] };

type DatasetMeta = { fullRange: DateRange; maxRecordSpanMs: number };

export type DatasetSource = {
  fullRange: DateRange;
  query: (range: DateRange) => PromiseLike<StoredDataset | null>;
};

const isAvailable = () => typeof indexedDB !== "undefined";

const openDatabase = async () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("timeline-lens", 2);
    request.addEventListener("upgradeneeded", () => {
      const database = request.result;
      if (database.objectStoreNames.contains("datasets")) {
        database.deleteObjectStore("datasets");
      }
      for (const name of DATA_STORES) {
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
      const transaction = database.transaction(stores, mode);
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

export const saveDataset = async ({ entries, records }: StoredDataset) => {
  if (!isAvailable()) {
    return;
  }
  const meta: DatasetMeta = {
    fullRange: datasetRange(entries),
    maxRecordSpanMs: records.reduce((max, record) => Math.max(max, record.end - record.start), 0),
  };
  await runTransaction(ALL_STORES, "readwrite", (transaction) => {
    clearStores(transaction);
    for (const entry of entries) {
      transaction.objectStore(ENTRY_STORES[entry.kind]).add(entry);
    }
    const recordStore = transaction.objectStore("records");
    for (const record of records) {
      recordStore.add(record);
    }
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

const cachedQuery = (
  query: (bounds: { start: number; end: number }) => Promise<StoredDataset>,
): DatasetSource["query"] => {
  const cache = new Map<string, PromiseLike<StoredDataset | null>>();
  return (range) => {
    const key = `${range.from}/${range.to}`;
    const cached = cache.get(key);
    if (cached) {
      return cached;
    }
    const promise = query(rangeBounds(range)).catch(() => null);
    cache.set(key, promise);
    if (cache.size > 4) {
      cache.delete(cache.keys().next().value ?? key);
    }
    return promise;
  };
};

export const memorySource = ({ entries, records }: StoredDataset): DatasetSource => ({
  fullRange: datasetRange(entries),
  query: cachedQuery(async ({ start, end }) => ({
    entries: entries.filter((entry) => entry.start >= start && entry.start < end),
    records: records.filter((record) => record.start < end && record.end >= start),
  })),
});

export const loadStoredSource = async () => {
  if (!isAvailable()) {
    return;
  }
  const meta = await runTransaction(["meta"], "readonly", (transaction) => {
    const request = transaction.objectStore("meta").get("dataset") as IDBRequest<
      DatasetMeta | undefined
    >;
    return () => request.result;
  });
  if (!meta) {
    return;
  }
  return {
    fullRange: meta.fullRange,
    query: cachedQuery(async ({ start, end }) =>
      runTransaction(DATA_STORES, "readonly", (transaction) => {
        const entryRequests = Object.values(ENTRY_STORES).map(
          (name) =>
            transaction
              .objectStore(name)
              .index("start")
              .getAll(IDBKeyRange.bound(start, end, false, true)) as IDBRequest<TimelineEntry[]>,
        );
        const recordRequest = transaction
          .objectStore("records")
          .index("start")
          .getAll(IDBKeyRange.bound(start - meta.maxRecordSpanMs, end, false, true)) as IDBRequest<
          RawRecord[]
        >;
        return () => ({
          entries: entryRequests.flatMap((request) => request.result).toSorted(byStart),
          records: recordRequest.result.filter((record) => record.end >= start).toSorted(byStart),
        });
      }),
    ),
  } satisfies DatasetSource;
};
