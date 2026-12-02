import { readTimelineFiles } from "#/features/loader/read-files";

import type { LoadProgress } from "#/features/loader/read-files";
import type { StoredDataset } from "#/lib/timeline/storage";

export type WorkerResponse =
  | { type: "ready" }
  | ({ type: "progress" } & LoadProgress)
  | ({ type: "done" } & StoredDataset)
  | { type: "error"; message: string };

class WorkerUnavailableError extends Error {
  public override name = "WorkerUnavailableError";
}

const loadInWorker = async (
  worker: Worker,
  files: File[],
  onProgress: (progress: LoadProgress) => void,
) =>
  new Promise<StoredDataset>((resolve, reject) => {
    let ready = false;
    let lastActivityAt = Date.now();
    const watchdog = setInterval(() => {
      if (Date.now() - lastActivityAt > 30_000) {
        settle(
          new Error(
            "読み込みが進まなくなりました。ファイルを端末に保存してから選び直してください。",
          ),
        );
      }
    }, 1000);
    const settle = (result: StoredDataset | Error) => {
      clearInterval(watchdog);
      if (result instanceof Error) {
        reject(result);
      } else {
        resolve(result);
      }
    };
    worker.addEventListener("message", (event: MessageEvent<WorkerResponse>) => {
      lastActivityAt = Date.now();
      const message = event.data;
      if (message.type === "ready") {
        ready = true;
        worker.postMessage({ files });
      } else if (message.type === "progress") {
        onProgress(message);
      } else if (message.type === "done") {
        settle({ entries: message.entries, records: message.records });
      } else {
        settle(new Error(message.message));
      }
    });
    worker.addEventListener("messageerror", () => {
      settle(new Error("ファイルの解析中にエラーが発生しました。"));
    });
    worker.addEventListener("error", (event) => {
      event.preventDefault();
      settle(
        ready
          ? new Error(event.message || "ファイルの解析中にエラーが発生しました。")
          : new WorkerUnavailableError(event.message),
      );
    });
  });

export const loadTimelineFiles = async (
  files: File[],
  onProgress: (progress: LoadProgress) => void,
) => {
  let worker: Worker;
  try {
    worker = new Worker(new URL("parse.worker.ts", import.meta.url), { type: "module" });
  } catch {
    return readTimelineFiles(files, onProgress);
  }
  try {
    return await loadInWorker(worker, files, onProgress);
  } catch (error) {
    if (error instanceof WorkerUnavailableError) {
      return readTimelineFiles(files, onProgress);
    }
    throw error;
  } finally {
    worker.terminate();
  }
};
