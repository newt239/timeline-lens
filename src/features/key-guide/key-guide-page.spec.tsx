import { render, screen } from "@testing-library/react";
import { expect, test } from "vite-plus/test";

import { KeyGuidePage } from "#/features/key-guide/key-guide-page";

test("形式ごとにキーの解説表を出し、フッターにリンクを置く", () => {
  render(<KeyGuidePage />);

  expect(screen.getByRole("heading", { level: 1, name: "キーの解説" })).toBeInTheDocument();
  expect(screen.getByRole("table", { name: "semanticSegments" })).toBeInTheDocument();
  expect(screen.getByRole("table", { name: "rawSignals" })).toBeInTheDocument();
  expect(screen.getByText("position.speedMetersPerSecond")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "GitHub" })).toHaveAttribute(
    "href",
    "https://github.com/newt239/timeline-lens",
  );
  expect(screen.getByRole("link", { name: "newt239" })).toHaveAttribute(
    "href",
    "https://x.com/newt239",
  );
  expect(screen.queryByRole("navigation", { name: "形式" })).not.toBeInTheDocument();
});
