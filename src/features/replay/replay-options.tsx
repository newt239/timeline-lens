import type { ReactNode } from "react";

import { Card, Switch, ToggleButton, ToggleButtonGroup } from "@heroui/react";

import { setSearchParams, useSearchParams } from "#/lib/router";
import { DEFAULT_HOME_ZONE_RADIUS, HOME_ZONE_RADII } from "#/lib/timeline/home-zone";

const ZOOMS = [
  { id: "wide", label: "広め", offset: 0 },
  { id: "close", label: "近め", offset: 1 },
];

const BLUR_OFF_ID = "off";
const BLURS = [
  { id: BLUR_OFF_ID, label: "オフ", meters: undefined },
  ...HOME_ZONE_RADII.map((meters) => ({
    id: String(meters / 1000),
    label: `${meters / 1000}km`,
    meters,
  })),
];
const DEFAULT_BLUR_ID = String(DEFAULT_HOME_ZONE_RADIUS / 1000);

export const useReplayOptions = () => {
  const params = useSearchParams();
  const zoom = ZOOMS.find(({ id }) => id === params.get("zoom")) ?? ZOOMS[0]!;
  const blur =
    BLURS.find(({ id }) => id === params.get("blur")) ??
    BLURS.find(({ id }) => id === DEFAULT_BLUR_ID);
  return {
    follow: params.get("follow") !== "off",
    homeBlurId: blur?.id ?? DEFAULT_BLUR_ID,
    homeRadiusMeters: blur?.meters,
    isPlaceShifted: params.get("shift") === "on",
    isSteady: params.get("steady") !== "off",
    showsCard: params.get("card") !== "off",
    showsTime: params.get("time") !== "off",
    zoomId: zoom.id,
    zoomOffset: zoom.offset,
  };
};

type OptionSwitchProps = {
  children: ReactNode;
  isDisabled?: boolean;
  isSelected: boolean;
  param: string;
  defaultsTo?: "on" | "off";
};

const OptionSwitch = ({
  children,
  isDisabled,
  isSelected,
  param,
  defaultsTo = "on",
}: OptionSwitchProps) => (
  <Switch
    isDisabled={isDisabled}
    isSelected={isSelected}
    onChange={(next) => {
      const value = next ? "on" : "off";
      setSearchParams({ [param]: value === defaultsTo ? undefined : value });
    }}
  >
    <Switch.Content>
      <Switch.Control>
        <Switch.Thumb />
      </Switch.Control>
      <span className="font-medium">{children}</span>
    </Switch.Content>
  </Switch>
);

type ReplayOptionsProps = { canBlurHome: boolean; canShiftPlaces: boolean };

export const ReplayOptions = ({ canBlurHome, canShiftPlaces }: ReplayOptionsProps) => {
  const { follow, homeBlurId, isPlaceShifted, isSteady, showsCard, showsTime, zoomId } =
    useReplayOptions();
  return (
    <Card>
      <Card.Header>
        <Card.Title className="text-lg font-bold">再生オプション</Card.Title>
      </Card.Header>
      <Card.Content className="flex flex-col items-start gap-4">
        <OptionSwitch param="follow" isSelected={follow}>
          自動カメラ
        </OptionSwitch>
        <OptionSwitch param="steady" isSelected={isSteady}>
          地図の揺れを抑える
        </OptionSwitch>
        <div className="flex items-center gap-3">
          <span aria-hidden className="font-medium">
            自宅付近をぼかす
          </span>
          <ToggleButtonGroup
            aria-label="自宅付近をぼかす"
            size="sm"
            selectionMode="single"
            disallowEmptySelection
            isDisabled={!canBlurHome}
            selectedKeys={new Set([canBlurHome ? homeBlurId : BLUR_OFF_ID])}
            onSelectionChange={(keys) => {
              const [next = DEFAULT_BLUR_ID] = [...keys].map(String);
              setSearchParams({ blur: next === DEFAULT_BLUR_ID ? undefined : next });
            }}
          >
            {BLURS.map(({ id, label }, index) => (
              <ToggleButton key={id} id={id} className="tabular-nums">
                {index > 0 && <ToggleButtonGroup.Separator />}
                {label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </div>
        <OptionSwitch
          param="shift"
          defaultsTo="off"
          isDisabled={!canShiftPlaces}
          isSelected={isPlaceShifted && canShiftPlaces}
        >
          よく滞在する場所をずらす
        </OptionSwitch>
        <OptionSwitch param="card" isSelected={showsCard}>
          日付と移動手段を表示
        </OptionSwitch>
        <OptionSwitch param="time" isDisabled={!showsCard} isSelected={showsTime && showsCard}>
          時刻を表示
        </OptionSwitch>
        <div className="flex items-center gap-3">
          <span aria-hidden className="font-medium">
            表示範囲
          </span>
          <ToggleButtonGroup
            aria-label="表示範囲"
            size="sm"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={new Set([zoomId])}
            onSelectionChange={(keys) => {
              const [next = "wide"] = [...keys].map(String);
              setSearchParams({ zoom: next === "wide" ? undefined : next });
            }}
          >
            {ZOOMS.map(({ id, label }, index) => (
              <ToggleButton key={id} id={id}>
                {index > 0 && <ToggleButtonGroup.Separator />}
                {label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </div>
      </Card.Content>
    </Card>
  );
};
