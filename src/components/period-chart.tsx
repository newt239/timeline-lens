import { axisLabel, formatDistance, formatDuration, periodLabel } from "#/lib/date";

import type { Granularity } from "#/lib/date";
import type { PeriodStats } from "#/lib/timeline/stats";

export type ChartMetric = "distance" | "stay";

type Props = {
  periods: PeriodStats[];
  granularity: Granularity;
  metric: ChartMetric;
};

const HEIGHT = 160;
const LABEL_SPACE = 20;

export const PeriodChart = ({ periods, granularity, metric }: Props) => {
  const values = periods.map((period) =>
    metric === "distance" ? period.distanceMeters : period.stayMs,
  );
  const max = Math.max(1, ...values);
  const barWidth = Math.max(4, Math.min(28, 720 / Math.max(1, periods.length)));
  const gap = Math.max(2, barWidth * 0.25);
  const width = periods.length * (barWidth + gap);
  const labelEvery = Math.max(1, Math.ceil(periods.length / 8));

  if (periods.length === 0) {
    return <p className="py-8 text-center font-medium">この期間には記録がありません</p>;
  }

  return (
    <div className="overflow-x-auto">
      <svg
        width={width}
        height={HEIGHT + LABEL_SPACE}
        role="img"
        aria-label={metric === "distance" ? "期間ごとの移動距離" : "期間ごとの滞在時間"}
      >
        {periods.map((period, index) => {
          const value = values[index] ?? 0;
          const height = Math.max(value > 0 ? 2 : 0, (value / max) * HEIGHT);
          const text = metric === "distance" ? formatDistance(value) : formatDuration(value);
          return (
            <g key={period.key} transform={`translate(${index * (barWidth + gap)}, 0)`}>
              <title>{`${periodLabel(period.key, granularity)}: ${text}`}</title>
              <rect
                className="fill-accent"
                x={0}
                y={HEIGHT - height}
                width={barWidth}
                height={height}
                rx={Math.min(4, barWidth / 2)}
              />
              {index % labelEvery === 0 && (
                <text className="fill-foreground text-[10px]" x={0} y={HEIGHT + 14}>
                  {axisLabel(period.key, granularity)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
