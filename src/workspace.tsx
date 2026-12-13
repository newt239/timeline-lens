import { use, useDeferredValue, useMemo } from "react";
import type { ComponentProps } from "react";

import { Alert, Button } from "@heroui/react";
import {
  MapPinIcon,
  PlayCircleIcon,
  RobotIcon,
  SquaresFourIcon,
  TrashIcon,
} from "@phosphor-icons/react";

import { PageNav } from "#/components/page-nav";
import { RangeControls } from "#/components/range-controls";
import { SiteFooter } from "#/components/site-footer";
import { SiteHeader } from "#/components/site-header";
import { ExportPage } from "#/features/export/export-page";
import { FileLoader } from "#/features/loader/file-loader";
import { OverviewPage } from "#/features/overview/overview-page";
import { PlacesPage } from "#/features/places/places-page";
import { ReplayPage } from "#/features/replay/replay-page";
import { parseRange } from "#/lib/date";
import { setSearchParams, usePathname, useSearchParams } from "#/lib/router";
import { correctEntries } from "#/lib/timeline/correct";

import type { RestoredDataset } from "#/app";

type Props = {
  dataset: Promise<RestoredDataset>;
  storageError: string | undefined;
  onLoad: ComponentProps<typeof FileLoader>["onLoad"];
  onClear: () => void;
};

const PAGES = [
  { icon: SquaresFourIcon, label: "概要", path: "/" },
  { icon: MapPinIcon, label: "場所", path: "/places" },
  { icon: PlayCircleIcon, label: "再生", path: "/replay" },
  { icon: RobotIcon, label: "出力", path: "/export" },
];

export const Workspace = ({ dataset, storageError, onLoad, onClear }: Props) => {
  const { source, error } = use(dataset);
  const pathname = usePathname();
  const params = useSearchParams();
  const requested = source && parseRange(params.get("from"), params.get("to"), source.fullRange);
  const rangeKey = useDeferredValue(requested ? `${requested.from}/${requested.to}` : "");
  const [from = "", to = ""] = rangeKey.split("/");
  const range = { from, to };
  const data = source && from ? use(source.query(range)) : undefined;
  const entries = useMemo(() => correctEntries(data?.entries ?? []), [data]);
  const page = PAGES.find((item) => item.path === pathname) ?? PAGES[0]!;
  const message =
    error ?? (source && from && !data ? "保存したデータを読み出せませんでした。" : storageError);

  return (
    <div className={`flex min-h-dvh flex-col ${source ? "pb-28 lg:pb-8 lg:pl-28" : ""}`}>
      <SiteHeader>
        {source && (
          <Button size="sm" variant="danger-soft" onPress={onClear}>
            <TrashIcon aria-hidden weight="bold" />
            データを消去
          </Button>
        )}
      </SiteHeader>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 pb-16">
        {message && (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{message}</Alert.Title>
            </Alert.Content>
          </Alert>
        )}
        {source && requested ? (
          <>
            <h1 className="sr-only">{page.label}</h1>
            <RangeControls
              range={requested}
              fullRange={source.fullRange}
              onRangeChange={(next) => {
                setSearchParams({ from: next.from, to: next.to });
              }}
            />
            {page.path === "/" && <OverviewPage entries={entries} />}
            {page.path === "/places" && <PlacesPage entries={entries} />}
            {page.path === "/replay" && <ReplayPage key={rangeKey} entries={entries} />}
            {page.path === "/export" && <ExportPage records={data?.records ?? []} range={range} />}
            <PageNav items={PAGES} activePath={page.path} />
          </>
        ) : (
          <FileLoader onLoad={onLoad} />
        )}
      </main>
      <SiteFooter />
    </div>
  );
};
