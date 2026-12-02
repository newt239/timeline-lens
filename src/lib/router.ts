import { useSyncExternalStore } from "react";

const NAVIGATE_EVENT = "timeline-lens:navigate";

const subscribe = (listener: () => void) => {
  window.addEventListener("popstate", listener);
  window.addEventListener(NAVIGATE_EVENT, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(NAVIGATE_EVENT, listener);
  };
};

const getPathname = () => window.location.pathname;

export const usePathname = () => useSyncExternalStore(subscribe, getPathname);

export const navigate = (path: string) => {
  if (window.location.pathname === path) {
    return;
  }
  window.history.pushState(null, "", path);
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
  window.scrollTo({ behavior: "instant", top: 0 });
};
