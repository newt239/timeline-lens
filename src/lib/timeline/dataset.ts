import { correctEntries } from "#/lib/timeline/correct";
import { buildHomeZones } from "#/lib/timeline/home-zone";
import { buildPlaceShifts } from "#/lib/timeline/place-shift";
import { buildDays } from "#/lib/timeline/stats";

import type { AreaLocator } from "#/lib/area/locate";
import type { HomeZone } from "#/lib/timeline/home-zone";
import type { PlaceShift } from "#/lib/timeline/place-shift";
import type { DayStats } from "#/lib/timeline/stats";
import type { RawRecord, TimelineEntry } from "#/lib/timeline/types";

export type ParsedDataset = { entries: TimelineEntry[]; records: RawRecord[] };

export type PreparedDataset = ParsedDataset & {
  days: DayStats[];
  homeZones: HomeZone[];
  placeShifts: PlaceShift[];
};

export const prepareDataset = (
  { entries, records }: ParsedDataset,
  locate?: AreaLocator,
): PreparedDataset => {
  const corrected = correctEntries(entries, locate);
  return {
    days: buildDays(corrected),
    entries: corrected,
    homeZones: buildHomeZones(corrected),
    placeShifts: buildPlaceShifts(corrected),
    records,
  };
};
