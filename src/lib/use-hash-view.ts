import { useEffect, useState } from "react";

const readHash = <T extends string>(views: readonly T[], fallback: T): T => {
  const hash = window.location.hash.slice(1);
  return views.find((view) => view === hash) ?? fallback;
};

export const useHashView = <T extends string>(views: readonly T[], fallback: T) => {
  const [view, setView] = useState(() => readHash(views, fallback));
  useEffect(() => {
    const handleChange = () => {
      setView(readHash(views, fallback));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", handleChange);
    return () => {
      window.removeEventListener("hashchange", handleChange);
    };
  }, [views, fallback]);
  return view;
};
