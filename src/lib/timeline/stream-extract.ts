import { FORMAT_ARRAY_KEYS, parseElement } from "#/lib/timeline/parse";

import type { TimelineEntry, TimelineFormat } from "#/lib/timeline/types";

const OPEN = new Set(["{", "["]);
const CLOSE = new Set(["}", "]"]);

export const createTimelineExtractor = () => {
  const entries: TimelineEntry[] = [];
  let format: TimelineFormat | undefined;
  let depth = 0;
  let inString = false;
  let escaped = false;
  let keyParts: string[] | undefined;
  let lastKey = "";
  let arrayDepth: number | undefined;
  let elementParts: string[] | undefined;

  const finishElement = (last: string) => {
    if (!elementParts || !format) {
      return;
    }
    elementParts.push(last);
    entries.push(...parseElement(format, JSON.parse(elementParts.join(""))));
    elementParts = undefined;
  };

  const write = (chunk: string) => {
    let captureStart = elementParts ? 0 : -1;
    let keyStart = keyParts ? 0 : -1;
    for (let index = 0; index < chunk.length; index++) {
      const char = chunk[index];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (char === "\\") {
          escaped = true;
        } else if (char === '"') {
          inString = false;
          if (keyParts) {
            keyParts.push(chunk.slice(keyStart, index));
            lastKey = keyParts.join("");
            keyParts = undefined;
            keyStart = -1;
          }
        }
        continue;
      }
      if (char === '"') {
        inString = true;
        if (depth === 1 && arrayDepth === undefined) {
          keyParts = [];
          keyStart = index + 1;
        }
      } else if (char !== undefined && OPEN.has(char)) {
        if (depth === 0 && char === "[") {
          format = "ondevice-ios";
          arrayDepth = 1;
        } else if (depth === 1 && char === "[" && arrayDepth === undefined) {
          const detected = FORMAT_ARRAY_KEYS[lastKey];
          if (detected) {
            format = detected;
            arrayDepth = 2;
          }
        } else if (arrayDepth !== undefined && depth === arrayDepth) {
          elementParts = [];
          captureStart = index;
        }
        depth += 1;
      } else if (char !== undefined && CLOSE.has(char)) {
        depth -= 1;
        if (arrayDepth !== undefined && depth === arrayDepth && elementParts) {
          finishElement(chunk.slice(captureStart, index + 1));
          captureStart = -1;
        } else if (arrayDepth !== undefined && depth === arrayDepth - 1) {
          arrayDepth = undefined;
        }
      }
    }
    if (elementParts && captureStart >= 0) {
      elementParts.push(chunk.slice(captureStart));
    }
    if (keyParts && keyStart >= 0) {
      keyParts.push(chunk.slice(keyStart));
    }
  };

  const end = () => {
    if (depth !== 0 || inString) {
      throw new SyntaxError("JSON が途中で終わっています。");
    }
    return { entries, format };
  };

  return { end, write };
};
