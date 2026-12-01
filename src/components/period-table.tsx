import { formatDistance, formatDuration, periodLabel } from "#/lib/date";
import { activityLabel } from "#/lib/timeline/labels";
import { mainActivity } from "#/lib/timeline/stats";

import type { Granularity } from "#/lib/date";
import type { PeriodStats } from "#/lib/timeline/stats";

type Props = {
  periods: PeriodStats[];
  granularity: Granularity;
  onSelect: (key: string) => void;
};

export const PeriodTable = ({ periods, granularity, onSelect }: Props) => (
  <div className="table-scroll">
    <table>
      <thead>
        <tr>
          <th scope="col">期間</th>
          <th scope="col">訪問</th>
          <th scope="col">場所数</th>
          <th scope="col">滞在</th>
          <th scope="col">移動時間</th>
          <th scope="col">移動距離</th>
          <th scope="col">主な移動手段</th>
        </tr>
      </thead>
      <tbody>
        {periods.map((period) => {
          const main = mainActivity(period.byActivity);
          return (
            <tr key={period.key}>
              <th scope="row">
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    onSelect(period.key);
                  }}
                >
                  {periodLabel(period.key, granularity)}
                </button>
              </th>
              <td>{period.visitCount}</td>
              <td>{period.uniquePlaceCount}</td>
              <td>{formatDuration(period.stayMs)}</td>
              <td>{formatDuration(period.moveMs)}</td>
              <td>{formatDistance(period.distanceMeters)}</td>
              <td>{main ? activityLabel(main) : "-"}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
