import type { ReactNode } from "react";

import { Card, Switch, ToggleButton, ToggleButtonGroup } from "@heroui/react";

import { setSearchParams, useSearchParams } from "#/lib/router";

const ZOOMS = [
  { id: "wide", label: "広め", offset: -1 },
  { id: "normal", label: "標準", offset: 0 },
  { id: "close", label: "近め", offset: 1 },
];

export const useReplayOptions = () => {
  const params = useSearchParams();
  const zoom = ZOOMS.find(({ id }) => id === params.get("zoom")) ?? ZOOMS[1]!;
  return {
    follow: params.get("follow") !== "off",
    isHomeBlurred: params.get("blur") === "on",
    isSteady: params.get("steady") !== "off",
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

export const ReplayOptions = ({ canBlurHome }: { canBlurHome: boolean }) => {
  const { follow, isHomeBlurred, isSteady, showsTime, zoomId } = useReplayOptions();
  return (
    <Card>
      <Card.Header>
        <Card.Title className="text-lg font-bold">再生オプション</Card.Title>
      </Card.Header>
      <Card.Content className="flex flex-row flex-wrap items-center gap-x-6 gap-y-4">
        <OptionSwitch param="follow" isSelected={follow}>
          自動カメラ
        </OptionSwitch>
        <OptionSwitch param="steady" isSelected={isSteady}>
          地図の揺れを抑える
        </OptionSwitch>
        <OptionSwitch
          param="blur"
          defaultsTo="off"
          isDisabled={!canBlurHome}
          isSelected={isHomeBlurred && canBlurHome}
        >
          自宅付近をぼかす
        </OptionSwitch>
        <OptionSwitch param="time" isSelected={showsTime}>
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
              const [next = "normal"] = [...keys].map(String);
              setSearchParams({ zoom: next === "normal" ? undefined : next });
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
