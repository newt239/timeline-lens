import { useEffect, useState } from "react";

import { Button } from "@heroui/react";
import { TrashIcon } from "@phosphor-icons/react";

import type { Icon } from "@phosphor-icons/react";

export type NavItem = { id: string; label: string; icon: Icon };

type Props = {
  items: NavItem[];
  onClear: () => void;
};

const useActiveSection = (ids: string[]) => {
  const [activeId, setActiveId] = useState(ids[0]);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (records) => {
        const visible = records.find((record) => record.isIntersecting);
        if (visible) {
          setActiveId(visible.target.id);
        }
      },
      { rootMargin: "-35% 0px -60% 0px" },
    );
    for (const id of ids) {
      const element = document.querySelector(`#${id}`);
      if (element) {
        observer.observe(element);
      }
    }
    return () => {
      observer.disconnect();
    };
  }, [ids]);
  return activeId;
};

export const SectionNav = ({ items, onClear }: Props) => {
  const [ids] = useState(() => items.map((item) => item.id));
  const activeId = useActiveSection(ids);
  return (
    <nav
      aria-label="セクション"
      className="fixed inset-x-3 bottom-3 z-[1100] pb-[env(safe-area-inset-bottom)] lg:inset-x-auto lg:top-1/2 lg:bottom-auto lg:left-4 lg:-translate-y-1/2 lg:pb-0"
    >
      <div className="mx-auto flex max-w-md items-center gap-1 rounded-full border border-default bg-overlay/90 p-1.5 shadow-overlay backdrop-blur-md lg:w-20 lg:flex-col lg:rounded-3xl lg:p-2">
        {items.map(({ icon: ItemIcon, id, label }) => {
          const isActive = id === activeId;
          return (
            <a
              key={id}
              href={`#${id}`}
              aria-current={isActive ? "location" : undefined}
              className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-full py-1.5 text-[11px] font-bold transition-colors lg:w-full lg:flex-none lg:rounded-2xl lg:py-2.5 ${isActive ? "bg-accent text-accent-foreground" : "text-foreground hover:bg-default"}`}
            >
              <ItemIcon aria-hidden className="size-5" weight={isActive ? "fill" : "bold"} />
              {label}
            </a>
          );
        })}
        <Button
          isIconOnly
          aria-label="保存したデータを消去"
          className="shrink-0 lg:mt-1"
          size="sm"
          variant="danger-soft"
          onPress={onClear}
        >
          <TrashIcon aria-hidden weight="bold" />
        </Button>
      </div>
    </nav>
  );
};
