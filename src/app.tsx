import { startTransition, Suspense, useState } from "react";

import { Spinner } from "@heroui/react";

import { migrateStoredData } from "#/features/loader/migrate";
import { setSearchParams } from "#/lib/router";
import { clearStoredDataset, loadStoredSource, memorySource } from "#/lib/timeline/storage";
import { Workspace } from "#/workspace";

import type { DatasetSource } from "#/lib/timeline/storage";

export type RestoredDataset = {
  source?: DatasetSource;
  isSample?: boolean;
  error?: string;
};

const restoreDataset = async (): Promise<RestoredDataset> => {
  try {
    return { source: await loadStoredSource(migrateStoredData) };
  } catch {
    return { error: "保存したデータを読み出せませんでした。" };
  }
};

export const App = () => {
  const [dataset, setDataset] = useState(restoreDataset);
  const [storageError, setStorageError] = useState<string>();

  const showDataset = (next: Promise<RestoredDataset>, error?: string) => {
    setStorageError(error);
    setSearchParams({}, "");
    startTransition(() => {
      setDataset(next);
    });
  };

  const closeDataset = () => {
    showDataset(Promise.resolve({}));
    window.scrollTo({ top: 0 });
  };

  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center">
          <Spinner aria-label="保存したデータを読み出し中" />
        </div>
      }
    >
      <Workspace
        dataset={dataset}
        storageError={storageError}
        onLoad={(loaded) => {
          if (loaded.kind === "stored") {
            showDataset(restoreDataset());
            return;
          }
          showDataset(
            Promise.resolve({
              isSample: loaded.kind === "sample",
              source: memorySource(loaded.dataset),
            }),
            loaded.kind === "unsaved"
              ? "端末に保存できませんでした。リロードすると読み込み直しが必要です。"
              : undefined,
          );
        }}
        onCloseSample={closeDataset}
        onClear={() => {
          closeDataset();
          clearStoredDataset().catch(() => {
            setStorageError("保存したデータを消去できませんでした。");
          });
        }}
      />
    </Suspense>
  );
};
