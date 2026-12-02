import { Card } from "@heroui/react";
import { BriefcaseIcon, HouseIcon, MapPinIcon } from "@phosphor-icons/react";

import { ActivityIcon } from "#/components/activity-icon";
import { ValueWithUnit } from "#/components/value-with-unit";
import { distanceParts, durationParts } from "#/lib/date";
import { activityLabel } from "#/lib/timeline/labels";

import type { ActivityTotals, PlaceStats } from "#/lib/timeline/stats";

const placeName = (place: PlaceStats) =>
  place.name ??
  (place.semanticType === "HOME"
    ? "自宅"
    : place.semanticType === "WORK"
      ? "職場"
      : `${place.location.lat.toFixed(3)}, ${place.location.lng.toFixed(3)}`);

const PlaceIcon = ({ place }: { place: PlaceStats }) => {
  const Component =
    place.semanticType === "HOME"
      ? HouseIcon
      : place.semanticType === "WORK"
        ? BriefcaseIcon
        : MapPinIcon;
  return <Component aria-hidden className="size-5 shrink-0 text-accent" weight="bold" />;
};

export const TopPlaces = ({ places }: { places: PlaceStats[] }) => (
  <Card>
    <Card.Header>
      <Card.Title className="text-lg font-bold">よく滞在した場所</Card.Title>
    </Card.Header>
    <Card.Content>
      <ol className="flex flex-col gap-3">
        {places.map((place) => (
          <li key={place.key} className="flex items-center gap-3">
            <PlaceIcon place={place} />
            <span className="min-w-0 flex-1 truncate font-medium">{placeName(place)}</span>
            <ValueWithUnit
              parts={durationParts(place.stayMs)}
              valueClassName="text-lg font-bold"
              unitClassName="text-xs"
            />
          </li>
        ))}
      </ol>
    </Card.Content>
  </Card>
);

export const ActivityBreakdown = ({
  byActivity,
}: {
  byActivity: Record<string, ActivityTotals>;
}) => {
  const rows = Object.entries(byActivity).toSorted(
    ([, a], [, b]) => b.distanceMeters - a.distanceMeters,
  );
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
