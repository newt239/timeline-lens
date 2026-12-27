import { useEffect, useRef } from "react";

import { Button } from "@heroui/react";
import { CaretDownIcon, CaretLeftIcon, CaretRightIcon, CaretUpIcon } from "@phosphor-icons/react";
import { DomEvent } from "leaflet";
import { useMap } from "react-leaflet";

type Props = { placement: "bottom-left" | "top-right" };

const PAN_RATIO = 1 / 3;

const PLACEMENTS = {
  "bottom-left": "bottom-[calc(var(--map-edge-radius)+0.75rem)] left-3 sm:bottom-3",
  "top-right": "top-3 right-3",
};

const DIRECTIONS = [
  { cell: "col-start-2 row-start-1", icon: CaretUpIcon, label: "上へ移動", x: 0, y: -1 },
  { cell: "col-start-1 row-start-2", icon: CaretLeftIcon, label: "左へ移動", x: -1, y: 0 },
  { cell: "col-start-3 row-start-2", icon: CaretRightIcon, label: "右へ移動", x: 1, y: 0 },
  { cell: "col-start-2 row-start-3", icon: CaretDownIcon, label: "下へ移動", x: 0, y: 1 },
];

export const MapPanButtons = ({ placement }: Props) => {
  const map = useMap();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ref.current) {
      DomEvent.disableClickPropagation(ref.current);
      DomEvent.disableScrollPropagation(ref.current);
    }
  }, []);

  return (
    <div
      ref={ref}
      role="group"
      aria-label="地図の移動"
      className={`absolute z-[1000] grid grid-cols-3 grid-rows-3 rounded-full border border-default bg-overlay p-1 text-overlay-foreground shadow-overlay ${PLACEMENTS[placement]}`}
    >
      {DIRECTIONS.map(({ cell, icon: Icon, label, x, y }) => (
        <div key={label} className={cell}>
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            aria-label={label}
            onPress={() => {
              const size = map.getSize();
              map.panBy([x * size.x * PAN_RATIO, y * size.y * PAN_RATIO]);
            }}
          >
            <Icon aria-hidden weight="bold" />
          </Button>
        </div>
      ))}
    </div>
  );
};
