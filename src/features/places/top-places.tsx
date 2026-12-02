import { Card } from "@heroui/react";
import { BriefcaseIcon, HouseIcon, MapPinIcon } from "@phosphor-icons/react";

import { ValueWithUnit } from "#/components/value-with-unit";
import { durationParts } from "#/lib/date";
import { SEMANTIC_LABELS } from "#/lib/timeline/labels";

import type { PlaceStats } from "#/lib/timeline/stats";

const PLACE_ICONS = { HOME: HouseIcon, OTHER: MapPinIcon, WORK: BriefcaseIcon };

export const TopPlaces = ({ places }: { places: PlaceStats[] }) => (
  <Card>
    <Card.Header>
      <Card.Title className="text-lg font-bold">よく滞在した場所</Card.Title>
    </Card.Header>
    <Card.Content>
      <ol className="flex flex-col gap-3">
        {places.map((place) => {
          const PlaceIcon = PLACE_ICONS[place.semanticType];
          return (
            <li key={place.key} className="flex items-center gap-3">
              <PlaceIcon aria-hidden className="size-5 shrink-0 text-accent" weight="bold" />
              <span className="min-w-0 flex-1 truncate font-medium">
                {place.name ??
                  SEMANTIC_LABELS[place.semanticType] ??
                  `${place.location.lat.toFixed(3)}, ${place.location.lng.toFixed(3)}`}
              </span>
              <ValueWithUnit
                parts={durationParts(place.stayMs)}
                valueClassName="text-lg font-bold"
                unitClassName="text-xs"
              />
            </li>
          );
        })}
      </ol>
    </Card.Content>
  </Card>
);
