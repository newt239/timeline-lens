import { endOfDateKey, startOfDateKey, toDateKey } from "#/lib/date";

import type { DateRange } from "#/lib/timeline/stats";
import type { RawRecord, TimelineEntry } from "#/lib/timeline/types";

const DB_NAME = "timeline-lens";
const DB_VERSION = 2;
const LEGACY_STORES = ["datasets"];

const ENTRY_STORES = {
  activity: "activities",
  path: "paths",
  visit: "visits",
} as const satisfies Record<TimelineEntry["kind"], string>;

const RECORD_STORE = "records";
const META_STORE = "meta";
const META_KEY = "dataset";
const START_INDEX = "start";

const DATA_STORES = [...Object.values(ENTRY_STORES), RECORD_STORE];
const ALL_STORES = [...DATA_STORES, META_STORE];

export type StoredDataset = { entries: TimelineEntry[]; records: RawRecord[] };

export type DatasetMeta = {
  fullRange: DateRange;
  maxRecordSpanMs: number;
  savedAt: number;
};

const isAvailable = () => typeof indexedDB !== "undefined";

const openDatabase = async () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.addEventListener("upgradeneeded", () => {
      const database = request.result;
      for (const name of LEGACY_STORES) {
        if (database.objectStoreNames.contains(name)) {
          database.deleteObjectStore(name);
        }
      }
      for (const name of DATA_STORES) {
        if (!database.objectStoreNames.contains(name)) {
          database
            .createObjectStore(name, { autoIncrement: true })
            .createIndex(START_INDEX, START_INDEX);
        }
      }
      if (!database.objectStoreNames.contains(META_STORE)) {
        database.createObjectStore(META_STORE);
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

export const datasetRange = (entries: TimelineEntry[]): DateRange => {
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
    savedAt: Date.now(),
  };
  await runTransaction(ALL_STORES, "readwrite", (transaction) => {
    for (const name of ALL_STORES) {
      transaction.objectStore(name).clear();
    }
    for (const entry of entries) {
      transaction.objectStore(ENTRY_STORES[entry.kind]).add(entry);
    }
    const recordStore = transaction.objectStore(RECORD_STORE);
    for (const record of records) {
      recordStore.add(record);
    }
    transaction.objectStore(META_STORE).put(meta, META_KEY);
    return () => {};
  });
};

export const loadDatasetMeta = async (): Promise<DatasetMeta | undefined> => {
  if (!isAvailable()) {
    return undefined;
  }
  return runTransaction([META_STORE], "readonly", (transaction) => {
    const request = transaction.objectStore(META_STORE).get(META_KEY) as IDBRequest<
      DatasetMeta | undefined
    >;
    return () => request.result;
  });
};

const byStart = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  a.start - b.start || a.end - b.end;

export const queryDataset = async (meta: DatasetMeta, range: DateRange): Promise<StoredDataset> => {
  if (!isAvailable()) {
    return { entries: [], records: [] };
  }
  const from = startOfDateKey(range.from);
  const to = endOfDateKey(range.to);
  const entryStores = Object.values(ENTRY_STORES);
  return runTransaction(DATA_STORES, "readonly", (transaction) => {
    const entryRequests = entryStores.map(
      (name) =>
        transaction
          .objectStore(name)
          .index(START_INDEX)
          .getAll(IDBKeyRange.bound(from, to, false, true)) as IDBRequest<TimelineEntry[]>,
    );
    const recordRequest = transaction
      .objectStore(RECORD_STORE)
      .index(START_INDEX)
      .getAll(IDBKeyRange.bound(from - meta.maxRecordSpanMs, to, false, true)) as IDBRequest<
      RawRecord[]
    >;
    return () => ({
      entries: entryRequests.flatMap((request) => request.result).toSorted(byStart),
      records: recordRequest.result.filter((record) => record.end >= from).toSorted(byStart),
    });
  });
};

export const clearStoredDataset = async () => {
  if (!isAvailable()) {
    return;
  }
  await runTransaction(ALL_STORES, "readwrite", (transaction) => {
    for (const name of ALL_STORES) {
      transaction.objectStore(name).clear();
    }
    return () => {};
  });
};
