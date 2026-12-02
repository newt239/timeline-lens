import type { TimelineEntry } from "#/lib/timeline/types";

const DB_NAME = "timeline-lens";
const STORE_NAME = "datasets";
const CURRENT_KEY = "current";

type StoredDataset = { entries: TimelineEntry[]; savedAt: number };

const isAvailable = () => typeof indexedDB !== "undefined";

const openDatabase =  async () =>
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

export const saveEntries = async (entries: TimelineEntry[]) => {
  if (!isAvailable()) {
    return;
  }
  const dataset: StoredDataset = { entries, savedAt: Date.now() };
  await runInStore("readwrite", (store) => store.put(dataset, CURRENT_KEY));
};

export const loadStoredEntries = async () => {
  if (!isAvailable()) {
    return;
  }
  const dataset = await runInStore<StoredDataset | undefined>("readonly", (store) =>
    store.get(CURRENT_KEY),
  );
  return dataset?.entries;
};

export const clearStoredEntries = async () => {
  if (!isAvailable()) {
    return;
  }
  await runInStore("readwrite", (store) => store.delete(CURRENT_KEY));
};
