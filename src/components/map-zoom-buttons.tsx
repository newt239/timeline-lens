import { useEffect, useRef } from "react";

import { Button } from "@heroui/react";
import { MinusIcon, PlusIcon } from "@phosphor-icons/react";
import { DomEvent } from "leaflet";
import { useMap } from "react-leaflet";

export const MapZoomButtons = () => {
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
      className="absolute top-3 left-3 z-[1000] flex flex-col gap-0.5 rounded-3xl border border-default bg-overlay p-1 text-overlay-foreground shadow-overlay"
    >
      <Button
        isIconOnly
        size="sm"
        variant="ghost"
        aria-label="拡大"
        onPress={() => {
          map.zoomIn();
        }}
      >
        <PlusIcon aria-hidden weight="bold" />
      </Button>
      <Button
        isIconOnly
        size="sm"
        variant="ghost"
        aria-label="縮小"
        onPress={() => {
          map.zoomOut();
        }}
      >
        <MinusIcon aria-hidden weight="bold" />
      </Button>
    </div>
  );
};
