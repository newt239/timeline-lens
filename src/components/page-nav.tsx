import type { MouseEvent } from "react";

import { navigate, useSearchParams } from "#/lib/router";

import type { Icon } from "@phosphor-icons/react";

type Props = {
  items: { path: string; label: string; icon: Icon }[];
  activePath: string;
};

export const PageNav = ({ items, activePath }: Props) => {
  const search = useSearchParams().toString();
  return (
    <nav
      aria-label="ページ"
      className="fixed inset-x-3 bottom-3 z-[1100] pb-[env(safe-area-inset-bottom)] lg:inset-x-auto lg:top-1/2 lg:bottom-auto lg:left-[calc(1rem+max(0px,(100%-79rem)/2))] lg:-translate-y-1/2 lg:pb-0"
    >
      <div className="mx-auto flex max-w-md items-center gap-1 rounded-full border border-default bg-overlay/90 p-1.5 shadow-overlay backdrop-blur-md lg:w-24 lg:flex-col lg:rounded-3xl lg:p-2">
        {items.map(({ icon: ItemIcon, label, path }) => {
          const isActive = path === activePath;
          return (
            <a
              key={path}
              href={search ? `${path}?${search}` : path}
              aria-current={isActive ? "page" : undefined}
              onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                if (
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey ||
                  event.button !== 0
                ) {
                  return;
                }
                event.preventDefault();
                navigate(path);
              }}
              className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-full py-1.5 text-[11px] font-bold whitespace-nowrap transition-colors lg:w-full lg:flex-none lg:rounded-2xl lg:py-2.5 ${isActive ? "bg-accent text-accent-foreground" : "text-foreground hover:bg-default"}`}
            >
              <ItemIcon aria-hidden className="size-5" weight={isActive ? "fill" : "bold"} />
              {label}
            </a>
          );
        })}
      </div>
    </nav>
  );
};
