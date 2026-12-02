import type { LoadProgress, LoadResult, WorkerResponse } from "#/lib/timeline/load-messages";

export const loadTimelineFiles = async (
  files: File[],
  onProgress: (progress: LoadProgress) => void,
) => {
  const worker = new Worker(new URL("parse.worker.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise<LoadResult>((resolve, reject) => {
      worker.addEventListener("message", (event: MessageEvent<WorkerResponse>) => {
        const message = event.data;
        if (message.type === "progress") {
          onProgress(message);
        } else if (message.type === "done") {
          resolve({ entries: message.entries, formats: message.formats });
        } else {
          reject(new Error(message.message));
        }
      });
      worker.addEventListener("error", (event) => {
        reject(new Error(event.message || "ファイルの解析中にエラーが発生しました。"));
      });
      worker.postMessage({ files });
    });
  } finally {
    worker.terminate();
  }
};
