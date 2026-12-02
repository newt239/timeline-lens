import { StrictMode } from "react";

import { I18nProvider } from "@heroui/react";
import { createRoot } from "react-dom/client";

import { App } from "#/app";
import { KeyGuidePage } from "#/features/key-guide/key-guide-page";
import "leaflet/dist/leaflet.css";

import "#/index.css";

const colorScheme = window.matchMedia("(prefers-color-scheme: dark)");
const applyColorScheme = () => {
  document.documentElement.classList.toggle("dark", colorScheme.matches);
  document.documentElement.dataset.theme = colorScheme.matches ? "dark" : "light";
};
applyColorScheme();
colorScheme.addEventListener("change", applyColorScheme);

const rootElement = document.querySelector("#root");

if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <I18nProvider locale="ja-JP">
        {window.location.pathname === "/keys" ? <KeyGuidePage /> : <App />}
      </I18nProvider>
    </StrictMode>,
  );
}
