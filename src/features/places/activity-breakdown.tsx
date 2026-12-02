import { Card } from "@heroui/react";

import { ActivityIcon } from "#/components/activity-icon";
import { ValueWithUnit } from "#/components/value-with-unit";
import { distanceParts } from "#/lib/date";
import { activityLabel } from "#/lib/timeline/labels";
import { rankActivities } from "#/lib/timeline/stats";

import type { PeriodStats } from "#/lib/timeline/stats";

export const ActivityBreakdown = ({ byActivity }: Pick<PeriodStats, "byActivity">) => {
  const rows = rankActivities(byActivity);
  const max = Math.max(1, ...rows.map(([, totals]) => totals.distanceMeters));
  return (
    <Card>
      <Card.Header>
        <Card.Title className="text-lg font-bold">移動手段</Card.Title>
      </Card.Header>
      <Card.Content>
        <ul className="flex flex-col gap-4">
          {rows.map(([type, totals]) => (
            <li key={type} className="flex flex-col gap-1.5">
              <div className="flex items-center gap-3">
                <ActivityIcon type={type} className="size-5 shrink-0 text-accent" />
                <span className="flex-1 font-medium">{activityLabel(type)}</span>
                <ValueWithUnit
                  parts={distanceParts(totals.distanceMeters)}
                  valueClassName="text-lg font-bold"
                  unitClassName="text-xs"
                />
              </div>
              <div className="h-1.5 rounded-full bg-accent-soft">
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${(totals.distanceMeters / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card>
  );
};
