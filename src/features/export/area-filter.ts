import { rawRecordPlaces } from "#/lib/timeline/parse";

import type { Area, AreaLocator } from "#/lib/area/locate";
import type { RawRecord } from "#/lib/timeline/types";

export type AreaRecord = { areas: Area[]; record: RawRecord };

export type PrefectureNode = {
  code: string;
  name: string;
  count: number;
  municipalities: { code: string; name: string; count: number }[];
};

const prefectureCode = (area: Area) => area.code.slice(0, 2);

export const locateRecords = (records: RawRecord[], locate: AreaLocator) => {
  const cache = new Map<string, Area | undefined>();
  const located: AreaRecord[] = [];
  for (const record of records) {
    const areas = new Map<string, Area>();
    for (const place of rawRecordPlaces(record)) {
      const key = `${place.lat},${place.lng}`;
      const area = cache.has(key) ? cache.get(key) : locate(place);
      cache.set(key, area);
      if (area) {
        areas.set(area.code, area);
      }
    }
    if (areas.size > 0) {
      located.push({ areas: [...areas.values()], record });
    }
  }
  return located;
};

export const buildAreaTree = (located: AreaRecord[]) => {
  const prefectures = new Map<string, PrefectureNode>();
  const counts = new Map<string, { area: Area; count: number }>();
  for (const { areas } of located) {
    const counted = new Set<string>();
    for (const area of areas) {
      const code = prefectureCode(area);
      const prefecture = prefectures.get(code) ?? {
        code,
        count: 0,
        municipalities: [],
        name: area.prefecture,
      };
      if (!counted.has(code)) {
        counted.add(code);
        prefecture.count += 1;
      }
      prefectures.set(code, prefecture);
      const municipality = counts.get(area.code) ?? { area, count: 0 };
      municipality.count += 1;
      counts.set(area.code, municipality);
    }
  }
  for (const { area, count } of counts.values()) {
    prefectures.get(prefectureCode(area))?.municipalities.push({
      code: area.code,
      count,
      name: area.name,
    });
  }
  for (const prefecture of prefectures.values()) {
    prefecture.municipalities.sort((a, b) => a.code.localeCompare(b.code));
  }
  return [...prefectures.values()].toSorted((a, b) => a.code.localeCompare(b.code));
};

export const isRecordSelected = ({ areas }: AreaRecord, selected: ReadonlySet<string>) =>
  areas.some((area) => selected.has(area.code) || selected.has(prefectureCode(area)));

export const toggleArea = (
  selected: readonly string[],
  tree: PrefectureNode[],
  code: string,
  isSelected: boolean,
) => {
  const prefecture = tree.find((node) => node.code === code.slice(0, 2));
  const inPrefecture = new Set([
    code.slice(0, 2),
    ...(prefecture?.municipalities.map((municipality) => municipality.code) ?? []),
  ]);
  const others = selected.filter((item) => !inPrefecture.has(item));
  if (code.length === 2) {
    return isSelected ? [...others, code] : others;
  }
  const current = new Set(
    selected.includes(code.slice(0, 2))
      ? prefecture?.municipalities.map((municipality) => municipality.code)
      : selected.filter((item) => inPrefecture.has(item)),
  );
  if (isSelected) {
    current.add(code);
  } else {
    current.delete(code);
  }
  const isWholePrefecture =
    prefecture?.municipalities.every((municipality) => current.has(municipality.code)) ?? false;
  return isWholePrefecture ? [...others, code.slice(0, 2)] : [...others, ...current];
};
