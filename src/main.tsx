import { StrictMode } from "react";

import { I18nProvider } from "@heroui/react";
import { createRoot } from "react-dom/client";

import { App } from "#/app";
import { syncColorScheme } from "#/lib/theme";
import "leaflet/dist/leaflet.css";

import "#/index.css";

syncColorScheme();

const rootElement = document.querySelector("#root");

if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <I18nProvider locale="ja-JP">
        <App />
      </I18nProvider>
    </StrictMode>,
  );
}
