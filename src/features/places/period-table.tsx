import { useState } from "react";

import { Button } from "@heroui/react";

import { ActivityIcon } from "#/components/activity-icon";
import { formatDistance, formatDuration, shortPeriodLabel } from "#/lib/date";
import { activityLabel } from "#/lib/timeline/labels";
import { rankActivities } from "#/lib/timeline/stats";

import type { Granularity } from "#/lib/date";
import type { PeriodStats } from "#/lib/timeline/stats";

type Props = {
  periods: PeriodStats[];
  granularity: Granularity;
  onSelect: (key: string) => void;
};

const PAGE_ROWS = 60;

export const PeriodTable = ({ periods, granularity, onSelect }: Props) => {
  const [rowCount, setRowCount] = useState(PAGE_ROWS);
  const remaining = periods.length - rowCount;
  return (
    <div className="-mx-4 flex flex-col items-center gap-3 overflow-x-auto px-4">
      <table className="w-full text-sm whitespace-nowrap tabular-nums">
        <thead>
          <tr className="border-b-2 border-default text-left">
            <th scope="col" className="py-2 pr-4 font-bold">
              期間
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-bold">
              移動距離
            </th>
            <th scope="col" className="hidden py-2 pr-4 text-right font-bold sm:table-cell">
              移動時間
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-bold">
              訪問
            </th>
            <th scope="col" className="py-2 font-bold">
              手段
            </th>
          </tr>
        </thead>
        <tbody>
          {periods.slice(0, rowCount).map((period) => {
            const main = rankActivities(period.byActivity)[0]?.[0];
            return (
              <tr key={period.key} className="border-b border-default">
                <th scope="row" className="py-1 pr-4 text-left">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="-ml-3 font-bold text-accent"
                    onPress={() => {
                      onSelect(period.key);
                    }}
                  >
                    {shortPeriodLabel(period.key, granularity)}
                  </Button>
                </th>
                <td className="py-1 pr-4 text-right font-bold">
                  {formatDistance(period.distanceMeters)}
                </td>
                <td className="hidden py-1 pr-4 text-right sm:table-cell">
                  {formatDuration(period.moveMs)}
                </td>
                <td className="py-1 pr-4 text-right">{period.visitCount}</td>
                <td className="py-1">
                  {main && (
                    <span className="inline-flex items-center gap-1.5">
                      <ActivityIcon type={main} className="size-4" />
                      <span className="sr-only sm:not-sr-only">{activityLabel(main)}</span>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {remaining > 0 && (
        <Button
          variant="secondary"
          onPress={() => {
            setRowCount((count) => count + PAGE_ROWS);
          }}
        >
          次の{Math.min(PAGE_ROWS, remaining)}件を表示
        </Button>
      )}
    </div>
  );
};
