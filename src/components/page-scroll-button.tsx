import { useSyncExternalStore } from "react";

import { Button } from "@heroui/react";
import { ArrowDownIcon, ArrowUpIcon } from "@phosphor-icons/react";

const EDGE_TOLERANCE_PX = 2;

const subscribe = (listener: () => void) => {
  const observer = new ResizeObserver(listener);
  observer.observe(document.body);
  window.addEventListener("scroll", listener, { passive: true });
  window.addEventListener("resize", listener);
  return () => {
    observer.disconnect();
    window.removeEventListener("scroll", listener);
    window.removeEventListener("resize", listener);
  };
};

const readScrollPosition = () => {
  const { clientHeight, scrollHeight } = document.documentElement;
  const scrollable = scrollHeight - clientHeight;
  if (scrollable <= EDGE_TOLERANCE_PX) {
    return "fixed";
  }
  return window.scrollY >= scrollable - EDGE_TOLERANCE_PX ? "bottom" : "above";
};

export const PageScrollButton = () => {
  const position = useSyncExternalStore(subscribe, readScrollPosition);
  if (position === "fixed") {
    return null;
  }
  const isAtBottom = position === "bottom";
  return (
    <div className="fixed right-[calc(1.75rem+max(0px,(100%-79rem)/2))] bottom-20 z-[1100] hidden lg:block min-[87rem]:right-[calc((100%-79rem)/2-2.75rem)] min-[87rem]:bottom-8">
      <Button
        isIconOnly
        variant="ghost"
        aria-label={isAtBottom ? "トップへスクロール" : "一番下へスクロール"}
        className="size-11 rounded-full border border-default bg-overlay/90 text-overlay-foreground shadow-overlay backdrop-blur-md"
        onPress={() => {
          window.scrollTo({ top: isAtBottom ? 0 : document.documentElement.scrollHeight });
        }}
      >
        {isAtBottom ? (
          <ArrowUpIcon aria-hidden weight="bold" />
        ) : (
          <ArrowDownIcon aria-hidden weight="bold" />
        )}
      </Button>
    </div>
  );
};
