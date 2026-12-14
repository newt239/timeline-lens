import { importTimelineFiles } from "#/features/loader/read-files";

import type { ImportResult, LoadProgress } from "#/features/loader/read-files";

export type WorkerResponse =
  | { type: "ready" }
  | ({ type: "progress" } & LoadProgress)
  | ({ type: "done" } & ImportResult)
  | { type: "error"; message: string };

class WorkerUnavailableError extends Error {
  public override name = "WorkerUnavailableError";
}

const loadInWorker = async (
  worker: Worker,
  files: File[],
  onProgress: (progress: LoadProgress) => void,
) =>
  new Promise<ImportResult>((resolve, reject) => {
    let ready = false;
    let lastActivityAt = Date.now();
    let isReading = true;
    const watchdog = setInterval(() => {
      if (isReading && Date.now() - lastActivityAt > 30_000) {
        settle(
          new Error(
            "読み込みが進まなくなりました。ファイルを端末に保存してから選び直してください。",
          ),
        );
      }
    }, 1000);
    const settle = (result: ImportResult | Error) => {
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
        isReading = message.phase === "read";
        onProgress(message);
      } else if (message.type === "done") {
        settle({ entryCount: message.entryCount, unsaved: message.unsaved });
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
    return importTimelineFiles(files, onProgress);
  }
  try {
    return await loadInWorker(worker, files, onProgress);
  } catch (error) {
    if (error instanceof WorkerUnavailableError) {
      return importTimelineFiles(files, onProgress);
    }
    throw error;
  } finally {
    worker.terminate();
  }
};
