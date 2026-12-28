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

const CARDS = [
  { id: "off", label: "非表示" },
  { id: "date", label: "日付" },
  { id: "activity", label: "移動手段" },
  { id: "time", label: "時刻" },
];
const DEFAULT_CARD_ID = "time";

export const useReplayOptions = () => {
  const params = useSearchParams();
  const zoom = ZOOMS.find(({ id }) => id === params.get("zoom")) ?? ZOOMS[0]!;
  const blur =
    BLURS.find(({ id }) => id === params.get("blur")) ??
    BLURS.find(({ id }) => id === DEFAULT_BLUR_ID);
  const cardLevel = Math.max(
    CARDS.findIndex(({ id }) => id === (params.get("card") ?? DEFAULT_CARD_ID)),
    0,
  );
  return {
    cardId: CARDS[cardLevel]!.id,
    follow: params.get("follow") !== "off",
    homeBlurId: blur?.id ?? DEFAULT_BLUR_ID,
    homeRadiusMeters: blur?.meters,
    isPlaceShifted: params.get("shift") === "on",
    isSteady: params.get("steady") !== "off",
    showsActivity: cardLevel >= 2,
    showsCard: cardLevel >= 1,
    showsTime: cardLevel >= 3,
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
  const { cardId, follow, homeBlurId, isPlaceShifted, isSteady, zoomId } = useReplayOptions();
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
        <OptionSwitch
          param="shift"
          defaultsTo="off"
          isDisabled={!canShiftPlaces}
          isSelected={isPlaceShifted && canShiftPlaces}
        >
          よく滞在する場所をずらす
        </OptionSwitch>
        <div className="flex items-center gap-3">
          <span aria-hidden className="font-medium">
            左上カード
          </span>
          <ToggleButtonGroup
            aria-label="左上カード"
            size="sm"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={new Set([cardId])}
            onSelectionChange={(keys) => {
              const [next = DEFAULT_CARD_ID] = [...keys].map(String);
              setSearchParams({ card: next === DEFAULT_CARD_ID ? undefined : next });
            }}
          >
            {CARDS.map(({ id, label }, index) => (
              <ToggleButton key={id} id={id}>
                {index > 0 && <ToggleButtonGroup.Separator />}
                {label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </div>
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
