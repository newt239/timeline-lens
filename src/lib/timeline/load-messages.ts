import type { RawRecord, TimelineEntry, TimelineFormat } from "#/lib/timeline/types";

type LoadPhase = "read" | "parse";

export type LoadProgress = {
  phase: LoadPhase;
  fileIndex: number;
  fileCount: number;
  fileName: string;
  loadedBytes: number;
  totalBytes: number;
};

export type LoadResult = {
  entries: TimelineEntry[];
  records: RawRecord[];
  formats: TimelineFormat[];
};

export type WorkerResponse =
  | { type: "ready" }
  | ({ type: "progress" } & LoadProgress)
  | ({ type: "done" } & LoadResult)
  | { type: "error"; message: string };
