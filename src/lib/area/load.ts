import areasUrl from "#/lib/area/japan-areas.json?url";
import { createAreaLocator } from "#/lib/area/locate";

import type { AreaLocator, AreaSource } from "#/lib/area/locate";

let pending: PromiseLike<AreaLocator | null> | undefined;

export const loadAreaLocator = (): PromiseLike<AreaLocator | null> => {
  pending ??= fetch(new URL(areasUrl, globalThis.location.href))
    .then(async (response) => response.json() as Promise<AreaSource>)
    .then(createAreaLocator)
    .catch(() => null);
  return pending;
};
