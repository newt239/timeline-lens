import { formatDistance, formatDuration, periodLabel } from "#/lib/date";

import type { Granularity } from "#/lib/date";
import type { PeriodStats } from "#/lib/timeline/stats";

type Metric = "distance" | "stay";

type Props = {
  periods: PeriodStats[];
  granularity: Granularity;
  metric: Metric;
  onSelect: (key: string) => void;
};

const HEIGHT = 160;

export const PeriodChart = ({ periods, granularity, metric, onSelect }: Props) => {
  const values = periods.map((period) =>
    metric === "distance" ? period.distanceMeters : period.stayMs,
  );
  const max = Math.max(1, ...values);
  const barWidth = Math.max(4, Math.min(28, 720 / Math.max(1, periods.length)));
  const gap = Math.max(1, barWidth * 0.2);
  const width = periods.length * (barWidth + gap);

  if (periods.length === 0) {
    return <p className="muted">この範囲には記録がありません。</p>;
  }

  return (
    <div className="chart-scroll">
      <svg
        width={width}
        height={HEIGHT + 20}
        role="img"
        aria-label={metric === "distance" ? "期間ごとの移動距離" : "期間ごとの滞在時間"}
      >
        {periods.map((period, index) => {
          const value = values[index] ?? 0;
          const height = (value / max) * HEIGHT;
          const label = periodLabel(period.key, granularity);
          const text = metric === "distance" ? formatDistance(value) : formatDuration(value);
          return (
            // oxlint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events
            <g
              key={period.key}
              className="bar"
              onClick={() => {
                onSelect(period.key);
              }}
              transform={`translate(${index * (barWidth + gap)}, 0)`}
            >
              <title>{`${label}: ${text}`}</title>
              <rect x={0} y={0} width={barWidth} height={HEIGHT} fill="transparent" />
              <rect x={0} y={HEIGHT - height} width={barWidth} height={height} rx={2} />
              {(index % Math.ceil(periods.length / 8) === 0 || periods.length <= 8) && (
                <text x={0} y={HEIGHT + 14} fontSize={10}>
                  {period.key.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
