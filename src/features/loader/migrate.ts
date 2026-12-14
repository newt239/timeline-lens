import { migrateStoredDataset } from "#/lib/timeline/storage";

export type MigrateResponse = { type: "done" } | { type: "error"; message: string };

const migrateInWorker = async (worker: Worker) =>
  new Promise<void>((resolve, reject) => {
    worker.addEventListener("message", (event: MessageEvent<MigrateResponse>) => {
      if (event.data.type === "done") {
        resolve();
      } else {
        reject(new Error(event.data.message));
      }
    });
    worker.addEventListener("error", (event) => {
      event.preventDefault();
      reject(new Error(event.message));
    });
  });

export const migrateStoredData = async () => {
  let worker: Worker;
  try {
    worker = new Worker(new URL("migrate.worker.ts", import.meta.url), { type: "module" });
  } catch {
    return migrateStoredDataset();
  }
  try {
    await migrateInWorker(worker);
  } catch {
    await migrateStoredDataset();
  } finally {
    worker.terminate();
  }
};
