import { importTimelineFiles, toErrorMessage } from "#/features/loader/read-files";

import type { WorkerResponse } from "#/features/loader/load-files";

self.addEventListener("message", (event: MessageEvent<{ files: File[] }>) => {
  importTimelineFiles(event.data.files, (progress) => {
    self.postMessage({ ...progress, type: "progress" } satisfies WorkerResponse);
  })
    .then((result) => {
      self.postMessage({ ...result, type: "done" } satisfies WorkerResponse);
    })
    .catch((error: unknown) => {
      self.postMessage({ message: toErrorMessage(error), type: "error" } satisfies WorkerResponse);
    });
});

self.postMessage({ type: "ready" } satisfies WorkerResponse);
