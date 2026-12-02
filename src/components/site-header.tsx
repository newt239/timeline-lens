import type { ReactNode } from "react";

import { MapTrifoldIcon } from "@phosphor-icons/react";

export const SiteHeader = ({ children }: { children?: ReactNode }) => (
  <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4">
    <a href="/" className="flex items-center gap-2 text-lg font-bold">
      <MapTrifoldIcon aria-hidden className="size-6 text-accent" weight="fill" />
      Timeline Lens
    </a>
    {children}
  </header>
);
