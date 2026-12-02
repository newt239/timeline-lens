import { Card } from "@heroui/react";
import { Clock, MapPin, Path, Timer } from "@phosphor-icons/react";

import { ValueWithUnit } from "#/components/value-with-unit";
import { distanceParts, durationParts } from "#/lib/date";

import type { ValueUnit } from "#/lib/date";
import type { PeriodStats } from "#/lib/timeline/stats";

import type { Icon } from "@phosphor-icons/react";

type Tile = { label: string; icon: Icon; parts: ValueUnit[] };

export const StatTiles = ({ total }: { total: PeriodStats }) => {
  const tiles: Tile[] = [
    { icon: Path, label: "移動距離", parts: distanceParts(total.distanceMeters) },
    { icon: Timer, label: "移動時間", parts: durationParts(total.moveMs) },
    {
      icon: MapPin,
      label: "訪問",
      parts: [{ unit: "件", value: total.visitCount.toLocaleString("ja-JP") }],
    },
    { icon: Clock, label: "滞在", parts: durationParts(total.stayMs) },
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
