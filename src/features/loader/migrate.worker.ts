import { migrateStoredDataset } from "#/lib/timeline/storage";

import type { MigrateResponse } from "#/features/loader/migrate";

migrateStoredDataset()
  .then(() => {
    self.postMessage({ type: "done" } satisfies MigrateResponse);
  })
  .catch((error: unknown) => {
    self.postMessage({
      message: error instanceof Error ? error.message : String(error),
      type: "error",
    } satisfies MigrateResponse);
  });
