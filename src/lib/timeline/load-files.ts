import { readTimelineFiles } from "#/lib/timeline/read-files";

import type { LoadProgress, LoadResult, WorkerResponse } from "#/lib/timeline/load-messages";

const STALL_TIMEOUT_MS = 30_000;
const STALL_CHECK_MS = 1000;

const STALLED_MESSAGE =
  "読み込みが進まなくなりました。ファイルを端末に保存してから選び直してください。";

const WORKER_FAILED_MESSAGE = "ファイルの解析中にエラーが発生しました。";

class WorkerUnavailableError extends Error {
  public override name = "WorkerUnavailableError";
}

const createWorker = () => {
  try {
    return new Worker(new URL("parse.worker.ts", import.meta.url), { type: "module" });
  } catch {
    return;
  }
};

const loadInWorker = async (
  worker: Worker,
  files: File[],
  onProgress: (progress: LoadProgress) => void,
) =>
  new Promise<LoadResult>((resolve, reject) => {
    let ready = false;
    let lastActivityAt = Date.now();
    const watchdog = setInterval(() => {
      if (Date.now() - lastActivityAt > STALL_TIMEOUT_MS) {
        clearInterval(watchdog);
        reject(new Error(STALLED_MESSAGE));
      }
    }, STALL_CHECK_MS);
    const finish = (settle: () => void) => {
      clearInterval(watchdog);
      settle();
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
        finish(() => {
          resolve({ entries: message.entries, formats: message.formats, records: message.records });
        });
      } else {
        finish(() => {
          reject(new Error(message.message));
        });
      }
    });
    worker.addEventListener("messageerror", () => {
      finish(() => {
        reject(new Error(WORKER_FAILED_MESSAGE));
      });
    });
    worker.addEventListener("error", (event) => {
      event.preventDefault();
      finish(() => {
        reject(
          ready
            ? new Error(event.message || WORKER_FAILED_MESSAGE)
            : new WorkerUnavailableError(event.message),
        );
      });
    });
  });

export const loadTimelineFiles = async (
  files: File[],
  onProgress: (progress: LoadProgress) => void,
) => {
  const worker = createWorker();
  if (!worker) {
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
