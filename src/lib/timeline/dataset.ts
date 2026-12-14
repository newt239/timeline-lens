import { correctEntries } from "#/lib/timeline/correct";
import { buildDays } from "#/lib/timeline/stats";

import type { DayStats } from "#/lib/timeline/stats";
import type { RawRecord, TimelineEntry } from "#/lib/timeline/types";

export type ParsedDataset = { entries: TimelineEntry[]; records: RawRecord[] };

export type PreparedDataset = ParsedDataset & { days: DayStats[] };

export const prepareDataset = ({ entries, records }: ParsedDataset): PreparedDataset => {
  const corrected = correctEntries(entries);
  return { days: buildDays(corrected), entries: corrected, records };
};
