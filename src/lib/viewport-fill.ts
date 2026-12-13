import { useCallback, useLayoutEffect, useState } from "react";

export const useViewportFillTop = () => {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [top, setTop] = useState<number>();

  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    const measure = () => {
      setTop(Math.round(element.getBoundingClientRect().top + window.scrollY));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [element]);

  const ref = useCallback((node: HTMLElement | null) => {
    setElement(node);
  }, []);

  return { ref, top };
};
