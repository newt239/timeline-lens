import { Card } from "@heroui/react";
import { ClockIcon, MapPinIcon, PathIcon, TimerIcon } from "@phosphor-icons/react";

import { ValueWithUnit } from "#/components/value-with-unit";
import { distanceParts, durationParts } from "#/lib/date";

import type { ValueUnit } from "#/lib/date";
import type { PeriodStats } from "#/lib/timeline/stats";

import type { Icon } from "@phosphor-icons/react";

type Tile = { label: string; icon: Icon; parts: ValueUnit[] };

export const StatTiles = ({ total }: { total: PeriodStats }) => {
  const tiles: Tile[] = [
    { icon: PathIcon, label: "移動距離", parts: distanceParts(total.distanceMeters) },
    { icon: TimerIcon, label: "移動時間", parts: durationParts(total.moveMs) },
    {
      icon: MapPinIcon,
      label: "訪問",
      parts: [{ unit: "件", value: total.visitCount.toLocaleString("ja-JP") }],
    },
    { icon: ClockIcon, label: "滞在", parts: durationParts(total.stayMs) },
  ];

  return (
    <section aria-label="合計" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map(({ icon: TileIcon, label, parts }) => (
        <Card key={label}>
          <Card.Content className="flex flex-col gap-2">
            <span className="flex items-center gap-1.5 text-sm font-bold">
              <TileIcon aria-hidden className="text-accent" weight="bold" />
              {label}
            </span>
            <ValueWithUnit
              parts={parts}
              valueClassName="text-[28px] leading-none font-bold tracking-tight sm:text-4xl"
              unitClassName="text-sm font-bold"
            />
          </Card.Content>
        </Card>
      ))}
    </section>
  );
};
