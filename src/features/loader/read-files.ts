import { createTimelineExtractor } from "#/lib/timeline/parse";

import type { StoredDataset } from "#/lib/timeline/storage";
import type { RawRecord, TimelineEntry } from "#/lib/timeline/types";

export type LoadProgress = {
  phase: "read" | "parse";
  fileIndex: number;
  fileCount: number;
  loadedBytes: number;
  totalBytes: number;
};

export const READ_FAILED_MESSAGE =
  "ファイルを読み込めませんでした。クラウド上のファイルは、いったん端末に保存してから選び直してください。";

export const EMPTY_FILE_MESSAGE =
  "ファイルが空です (0 バイト)。保存やダウンロードが途中で止まった可能性があるので、もう一度エクスポートしてください。";

export const UNSUPPORTED_FORMAT_MESSAGE =
  "対応していない形式です。タイムラインのエクスポート (Timeline.json) か、Takeout の Semantic Location History の JSON を選んでください。";

const CHUNK_BYTES = 4 * 1024 * 1024;

const readChunk = async (blob: Blob) => {
  try {
    if (typeof blob.arrayBuffer === "function") {
      return await blob.arrayBuffer();
    }
    return await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener("load", () => {
        resolve(reader.result as ArrayBuffer);
      });
      reader.addEventListener("error", () => {
        reject(reader.error ?? new Error(READ_FAILED_MESSAGE));
      });
      reader.readAsArrayBuffer(blob);
    });
  } catch {
    throw new Error(READ_FAILED_MESSAGE);
  }
};

export const streamFileText = async (
  file: Pick<Blob, "size" | "slice">,
  onChunk: (text: string, loadedBytes: number) => void,
) => {
  const decoder = new TextDecoder();
  for (let offset = 0; offset < file.size; offset += CHUNK_BYTES) {
    const end = Math.min(offset + CHUNK_BYTES, file.size);
    const buffer = await readChunk(file.slice(offset, end));
    onChunk(decoder.decode(new Uint8Array(buffer), { stream: true }), end);
  }
  const rest = decoder.decode();
  if (rest) {
    onChunk(rest, file.size);
  }
};

export const toErrorMessage = (error: unknown) =>
  error instanceof SyntaxError
    ? "JSON として読み込めませんでした。ファイルが壊れていないか確認してください。"
    : error instanceof Error
      ? error.message
      : String(error);

export const readTimelineFiles = async (
  files: File[],
  onProgress: (progress: LoadProgress) => void,
): Promise<StoredDataset> => {
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const unique = new Map<string, TimelineEntry>();
  let records: RawRecord[] = [];
  let doneBytes = 0;
  let lastPostedAt = 0;
  for (const [fileIndex, file] of files.entries()) {
    if (file.size === 0) {
      throw new Error(`${file.name}: ${EMPTY_FILE_MESSAGE}`);
    }
    const extractor = createTimelineExtractor();
    let result: ReturnType<typeof extractor.end>;
    try {
      await streamFileText(file, (text, loaded) => {
        extractor.write(text);
        const now = Date.now();
        if (now - lastPostedAt >= 100) {
          lastPostedAt = now;
          onProgress({
            fileCount: files.length,
            fileIndex,
            loadedBytes: doneBytes + loaded,
            phase: "read",
            totalBytes,
          });
        }
      });
      result = extractor.end();
    } catch (error) {
      throw new Error(`${file.name}: ${toErrorMessage(error)}`, { cause: error });
    }
    if (!result.format) {
      throw new Error(`${file.name}: ${UNSUPPORTED_FORMAT_MESSAGE}`);
    }
    doneBytes += file.size;
    for (const entry of result.entries) {
      unique.set(`${entry.kind}:${entry.start}:${entry.end}`, entry);
    }
    records = records.concat(result.records);
  }
  onProgress({
    fileCount: files.length,
    fileIndex: files.length - 1,
    loadedBytes: totalBytes,
    phase: "parse",
    totalBytes,
  });
  return {
    entries: [...unique.values()].toSorted((a, b) => a.start - b.start || a.end - b.end),
    records,
  };
};
