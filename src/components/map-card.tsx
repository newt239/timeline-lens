import type { CSSProperties, ReactNode } from "react";

import { Card } from "@heroui/react";

import { useViewportFillTop } from "#/lib/viewport-fill";

type Props = { label: string; children: ReactNode };

export const MapCard = ({ label, children }: Props) => {
  const { ref, top } = useViewportFillTop();
  return (
    <section
      ref={ref}
      aria-label={label}
      style={{ "--map-top": `${top ?? 0}px` } as CSSProperties}
      className="h-[max(360px,calc(100dvh-var(--map-top)-6rem))] lg:h-[max(420px,calc(100dvh-var(--map-top)-2rem))]"
    >
      <Card className="relative isolate size-full overflow-hidden p-0">
        {top !== undefined && children}
      </Card>
    </section>
  );
};
