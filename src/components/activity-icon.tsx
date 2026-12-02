import {
  AirplaneIcon,
  BicycleIcon,
  BoatIcon,
  BusIcon,
  CarIcon,
  MotorcycleIcon,
  PersonSimpleRunIcon,
  PersonSimpleWalkIcon,
  QuestionIcon,
  SnowflakeIcon,
  SubwayIcon,
  TrainIcon,
  TramIcon,
} from "@phosphor-icons/react";

import type { Icon } from "@phosphor-icons/react";

const ICONS: Record<string, Icon> = {
  CYCLING: BicycleIcon,
  FLYING: AirplaneIcon,
  IN_BUS: BusIcon,
  IN_FERRY: BoatIcon,
  IN_PASSENGER_VEHICLE: CarIcon,
  IN_SUBWAY: SubwayIcon,
  IN_TRAIN: TrainIcon,
  IN_TRAM: TramIcon,
  IN_VEHICLE: CarIcon,
  MOTORCYCLING: MotorcycleIcon,
  RUNNING: PersonSimpleRunIcon,
  SAILING: BoatIcon,
  SKIING: SnowflakeIcon,
  WALKING: PersonSimpleWalkIcon,
};

export const ActivityIcon = ({ type, className }: { type: string; className?: string }) => {
  const Component = ICONS[type] ?? QuestionIcon;
  return <Component aria-hidden className={className} weight="bold" />;
};
