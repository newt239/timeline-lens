import {
  Airplane,
  Bicycle,
  Boat,
  Bus,
  Car,
  Motorcycle,
  PersonSimpleRun,
  PersonSimpleWalk,
  Question,
  Snowflake,
  Subway,
  Train,
  Tram,
} from "@phosphor-icons/react";

import type { Icon } from "@phosphor-icons/react";

const ICONS: Record<string, Icon> = {
  CYCLING: Bicycle,
  FLYING: Airplane,
  IN_BUS: Bus,
  IN_FERRY: Boat,
  IN_PASSENGER_VEHICLE: Car,
  IN_SUBWAY: Subway,
  IN_TRAIN: Train,
  IN_TRAM: Tram,
  IN_VEHICLE: Car,
  MOTORCYCLING: Motorcycle,
  RUNNING: PersonSimpleRun,
  SAILING: Boat,
  SKIING: Snowflake,
  WALKING: PersonSimpleWalk,
};

export const ActivityIcon = ({ type, className }: { type: string; className?: string }) => {
  const Component = ICONS[type] ?? Question;
  return <Component aria-hidden className={className} weight="bold" />;
};
