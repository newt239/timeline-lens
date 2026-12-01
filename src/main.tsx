import { StrictMode } from "react";

import { createRoot } from "react-dom/client";

import { App } from "#/app";
import "leaflet/dist/leaflet.css";

import "#/index.css";

const rootElement = document.querySelector("#root");

if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
