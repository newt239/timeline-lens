import { startTransition, Suspense, useState } from "react";

import { Spinner } from "@heroui/react";

import { setSearchParams } from "#/lib/router";
import {
  clearStoredDataset,
  loadDatasetMeta,
  memorySource,
  saveDataset,
  storedSource,
} from "#/lib/timeline/storage";
import { Workspace } from "#/workspace";

import type { DatasetSource } from "#/lib/timeline/storage";

export type RestoredDataset = { source?: DatasetSource; error?: string };

const restoreDataset = async (): Promise<RestoredDataset> => {
  try {
    const meta = await loadDatasetMeta();
    return { source: meta && storedSource(meta) };
  } catch {
    return { error: "保存したデータを読み出せませんでした。" };
  }
};

export const App = () => {
  const [dataset, setDataset] = useState(restoreDataset);
  const [storageError, setStorageError] = useState<string>();

  const showDataset = (source: DatasetSource | undefined) => {
    setStorageError(undefined);
    setSearchParams({}, "");
    startTransition(() => {
      setDataset(Promise.resolve({ source }));
    });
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
        onLoad={(loaded, from) => {
          showDataset(memorySource(loaded));
          if (from === "file") {
            saveDataset(loaded).catch(() => {
              setStorageError("端末に保存できませんでした。リロードすると読み込み直しが必要です。");
            });
          }
        }}
        onClear={() => {
          showDataset(undefined);
          window.scrollTo({ top: 0 });
          clearStoredDataset().catch(() => {
            setStorageError("保存したデータを消去できませんでした。");
          });
        }}
      />
    </Suspense>
  );
};
