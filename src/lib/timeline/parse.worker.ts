import { EMPTY_FILE_MESSAGE, mergeEntries, UNSUPPORTED_FORMAT_MESSAGE } from "#/lib/timeline/parse";
import { streamFileText } from "#/lib/timeline/read-file";
import { createTimelineExtractor } from "#/lib/timeline/stream-extract";

import type { WorkerResponse } from "#/lib/timeline/load-messages";
import type { TimelineEntry, TimelineFormat } from "#/lib/timeline/types";

const post = (message: WorkerResponse) => {
  self.postMessage(message);
};

const PROGRESS_INTERVAL_MS = 100;

const errorMessage = (error: unknown) =>
  error instanceof SyntaxError
    ? "JSON として読み込めませんでした。ファイルが壊れていないか確認してください。"
    : error instanceof Error
      ? error.message
      : String(error);

self.addEventListener("message", (event: MessageEvent<{ files: File[] }>) => {
  const { files } = event.data;
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);

  const run = async () => {
    const lists: TimelineEntry[][] = [];
    const formats = new Set<TimelineFormat>();
    let doneBytes = 0;
    let lastPostedAt = 0;
    for (const [fileIndex, file] of files.entries()) {
      if (file.size === 0) {
        throw new Error(`${file.name}: ${EMPTY_FILE_MESSAGE}`);
      }
      const base = { fileCount: files.length, fileIndex, fileName: file.name, totalBytes };
      const extractor = createTimelineExtractor();
      await streamFileText(file, (text, loaded) => {
        extractor.write(text);
        const now = Date.now();
        if (now - lastPostedAt >= PROGRESS_INTERVAL_MS) {
          lastPostedAt = now;
          post({ ...base, loadedBytes: doneBytes + loaded, phase: "read", type: "progress" });
        }
      });
      doneBytes += file.size;
      const { entries, format } = extractor.end();
      if (!format) {
        throw new Error(`${file.name}: ${UNSUPPORTED_FORMAT_MESSAGE}`);
      }
      formats.add(format);
      lists.push(entries);
    }
    post({
      fileCount: files.length,
      fileIndex: files.length - 1,
      fileName: files.at(-1)?.name ?? "",
      loadedBytes: totalBytes,
      phase: "parse",
      totalBytes,
      type: "progress",
    });
    post({ entries: mergeEntries(...lists), formats: [...formats], type: "done" });
  };

  run().catch((error: unknown) => {
    post({ message: errorMessage(error), type: "error" });
  });
});
