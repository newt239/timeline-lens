import { useSyncExternalStore } from "react";

const subscribe = (listener: () => void) => {
  window.addEventListener("popstate", listener);
  window.addEventListener("timeline-lens:navigate", listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener("timeline-lens:navigate", listener);
  };
};

export const usePathname = () => useSyncExternalStore(subscribe, () => window.location.pathname);

export const useSearchParams = () =>
  new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search));

const changeUrl = (url: string, mode: "push" | "replace") => {
  if (`${window.location.pathname}${window.location.search}` === url) {
    return;
  }
  if (mode === "push") {
    window.history.pushState(null, "", url);
  } else {
    window.history.replaceState(null, "", url);
  }
  window.dispatchEvent(new Event("timeline-lens:navigate"));
};

export const navigate = (path: string) => {
  changeUrl(`${path}${window.location.search}`, "push");
  window.scrollTo({ behavior: "instant", top: 0 });
};

export const setSearchParams = (
  updates: Record<string, string | string[] | undefined>,
  base = window.location.search,
) => {
  const params = new URLSearchParams(base);
  for (const [key, value] of Object.entries(updates)) {
    params.delete(key);
    for (const item of [value ?? []].flat()) {
      params.append(key, item);
    }
  }
  const search = params.toString();
  changeUrl(`${window.location.pathname}${search ? `?${search}` : ""}`, "replace");
};
