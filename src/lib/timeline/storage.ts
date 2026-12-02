import type { RawRecord, TimelineEntry } from "#/lib/timeline/types";

const DB_NAME = "timeline-lens";
const STORE_NAME = "datasets";
const CURRENT_KEY = "current-v3";
const LEGACY_KEYS = ["current", "current-v2"];

export type StoredDataset = { entries: TimelineEntry[]; records: RawRecord[] };

type StoredRecord = StoredDataset & { savedAt: number };

const isAvailable = () => typeof indexedDB !== "undefined";

const openDatabase = async () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.addEventListener("upgradeneeded", () => {
      request.result.createObjectStore(STORE_NAME);
    });
    request.addEventListener("success", () => {
      resolve(request.result);
    });
    request.addEventListener("error", () => {
      reject(request.error ?? new Error("IndexedDB を開けませんでした。"));
    });
  });

const runInStore = async <T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
) => {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode);
      const request = action(transaction.objectStore(STORE_NAME));
      const fail = () => {
        reject(transaction.error ?? new Error("IndexedDB の操作に失敗しました。"));
      };
      transaction.addEventListener("complete", () => {
        resolve(request.result);
      });
      transaction.addEventListener("error", fail);
      transaction.addEventListener("abort", fail);
    });
  } finally {
    database.close();
  }
};

export const saveDataset = async ({ entries, records }: StoredDataset) => {
  if (!isAvailable()) {
    return;
  }
  const stored: StoredRecord = { entries, records, savedAt: Date.now() };
  await runInStore("readwrite", (store) => store.put(stored, CURRENT_KEY));
};

export const loadStoredDataset = async (): Promise<StoredDataset | undefined> => {
  if (!isAvailable()) {
    return undefined;
  }
  const stored = await runInStore<StoredRecord | undefined>("readonly", (store) =>
    store.get(CURRENT_KEY),
  );
  return stored ? { entries: stored.entries, records: stored.records } : undefined;
};

export const clearStoredDataset = async () => {
  if (!isAvailable()) {
    return;
  }
  for (const key of [CURRENT_KEY, ...LEGACY_KEYS]) {
    await runInStore("readwrite", (store) => store.delete(key));
  }
};
