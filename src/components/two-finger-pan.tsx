import { useEffect, useState } from "react";

import { useMap } from "react-leaflet";

const HINT_MS = 1200;
const IGNORED_TARGETS = ".leaflet-popup, button";

export const TwoFingerPan = () => {
  const map = useMap();
  const [isHintShown, setIsHintShown] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(pointer: coarse)");
    const container = map.getContainer();
    let timer: number | undefined;

    const hide = () => {
      window.clearTimeout(timer);
      setIsHintShown(false);
    };
    const apply = () => {
      if (query.matches) {
        map.dragging.disable();
      } else {
        map.dragging.enable();
        hide();
      }
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!query.matches) {
        return;
      }
      if (event.touches.length !== 1) {
        hide();
        return;
      }
      if (event.target instanceof Element && event.target.closest(IGNORED_TARGETS)) {
        return;
      }
      window.clearTimeout(timer);
      setIsHintShown(true);
      timer = window.setTimeout(() => {
        setIsHintShown(false);
      }, HINT_MS);
    };

    apply();
    query.addEventListener("change", apply);
    container.addEventListener("touchmove", onTouchMove, { passive: true });
    return () => {
      window.clearTimeout(timer);
      query.removeEventListener("change", apply);
      container.removeEventListener("touchmove", onTouchMove);
      map.dragging.enable();
    };
  }, [map]);

  if (!isHintShown) {
    return null;
  }
  return (
    <div className="pointer-events-none absolute inset-0 z-[1000] flex items-center justify-center p-4">
      <p className="rounded-full border border-default bg-overlay/90 px-4 py-2 text-sm font-medium text-overlay-foreground shadow-overlay">
        2本指で地図を移動
      </p>
    </div>
  );
};
