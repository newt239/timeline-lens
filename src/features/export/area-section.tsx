import { use, useMemo } from "react";

import { buildAreaTree, locateRecords } from "#/features/export/area-filter";
import { AreaPicker } from "#/features/export/area-picker";
import { loadAreaLocator } from "#/lib/area/load";

import type { RawRecord } from "#/lib/timeline/types";

type Props = {
  records: RawRecord[];
  selected: string[];
  onChange: (next: string[]) => void;
};

export const AreaSection = ({ records, selected, onChange }: Props) => {
  const locate = use(loadAreaLocator());
  const located = useMemo(
    () => (locate ? locateRecords(records, locate) : undefined),
    [records, locate],
  );
  const tree = useMemo(() => (located ? buildAreaTree(located) : undefined), [located]);
  if (!located || !tree) {
    return <p className="font-bold">市区町村の境界データを読み込めませんでした</p>;
  }
  return <AreaPicker tree={tree} total={located.length} selected={selected} onChange={onChange} />;
};
