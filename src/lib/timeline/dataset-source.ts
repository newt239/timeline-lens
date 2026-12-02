import { filterRecords } from "#/lib/timeline/raw-export";
import { filterByRange } from "#/lib/timeline/stats";
import { datasetRange, queryDataset } from "#/lib/timeline/storage";

import type { DateRange } from "#/lib/timeline/stats";
import type { DatasetMeta, StoredDataset } from "#/lib/timeline/storage";

export type DatasetSource = {
  fullRange: DateRange;
  query: (range: DateRange) => Promise<StoredDataset>;
};

export const memorySource = ({ entries, records }: StoredDataset): DatasetSource => ({
  fullRange: datasetRange(entries),
  query: async (range) => ({
    entries: filterByRange(entries, range),
    records: filterRecords(records, range),
  }),
});

export const storedSource = (meta: DatasetMeta): DatasetSource => ({
  fullRange: meta.fullRange,
  query: async (range) => queryDataset(meta, range),
});
