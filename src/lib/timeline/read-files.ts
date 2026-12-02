import { EMPTY_FILE_MESSAGE, mergeEntries, UNSUPPORTED_FORMAT_MESSAGE } from "#/lib/timeline/parse";
import { streamFileText } from "#/lib/timeline/read-file";
import { createTimelineExtractor } from "#/lib/timeline/stream-extract";

import type { LoadProgress, LoadResult } from "#/lib/timeline/load-messages";
import type { RawRecord, TimelineEntry, TimelineFormat } from "#/lib/timeline/types";

const PROGRESS_INTERVAL_MS = 100;

const BROKEN_JSON_MESSAGE =
  "JSON として読み込めませんでした。ファイルが壊れていないか確認してください。";

export const toErrorMessage = (error: unknown) =>
  error instanceof SyntaxError
    ? BROKEN_JSON_MESSAGE
    : error instanceof Error
      ? error.message
      : String(error);

export const readTimelineFiles = async (
  files: File[],
  onProgress: (progress: LoadProgress) => void,
): Promise<LoadResult> => {
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const lists: TimelineEntry[][] = [];
  let records: RawRecord[] = [];
  const formats = new Set<TimelineFormat>();
  let doneBytes = 0;
  let lastPostedAt = 0;
  for (const [fileIndex, file] of files.entries()) {
    if (file.size === 0) {
      throw new Error(`${file.name}: ${EMPTY_FILE_MESSAGE}`);
    }
    const base = { fileCount: files.length, fileIndex, fileName: file.name, totalBytes };
    const extractor = createTimelineExtractor();
    let result: ReturnType<typeof extractor.end>;
    try {
      await streamFileText(file, (text, loaded) => {
        extractor.write(text);
        const now = Date.now();
        if (now - lastPostedAt >= PROGRESS_INTERVAL_MS) {
          lastPostedAt = now;
          onProgress({ ...base, loadedBytes: doneBytes + loaded, phase: "read" });
        }
      });
      result = extractor.end();
    } catch (error) {
      throw new Error(`${file.name}: ${toErrorMessage(error)}`, { cause: error });
    }
    doneBytes += file.size;
    const { entries, format } = result;
    if (!format) {
      throw new Error(`${file.name}: ${UNSUPPORTED_FORMAT_MESSAGE}`);
    }
    formats.add(format);
    lists.push(entries);
    records = records.concat(result.records);
  }
  onProgress({
    fileCount: files.length,
    fileIndex: files.length - 1,
    fileName: files.at(-1)?.name ?? "",
    loadedBytes: totalBytes,
    phase: "parse",
    totalBytes,
  });
  return { entries: mergeEntries(...lists), formats: [...formats], records };
};
