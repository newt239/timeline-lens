import { readTimelineFiles, toErrorMessage } from "#/lib/timeline/read-files";

import type { WorkerResponse } from "#/lib/timeline/load-messages";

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
