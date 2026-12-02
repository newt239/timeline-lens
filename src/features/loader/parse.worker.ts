import { readTimelineFiles, toErrorMessage } from "#/features/loader/read-files";

import type { WorkerResponse } from "#/features/loader/load-files";

const post = (message: WorkerResponse) => {
  self.postMessage(message);
};

self.addEventListener("message", (event: MessageEvent<{ files: File[] }>) => {
  readTimelineFiles(event.data.files, (progress) => {
    post({ ...progress, type: "progress" });
  })
    .then((result) => {
      post({ ...result, type: "done" });
    })
    .catch((error: unknown) => {
      post({ message: toErrorMessage(error), type: "error" });
    });
});

post({ type: "ready" });
