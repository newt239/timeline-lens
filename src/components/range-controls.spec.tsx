import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { RangeControls } from "#/components/range-controls";

afterEach(cleanup);

test("読み込み中は期間のボタンを押せない", () => {
  const onRangeChange = vi.fn<() => void>();
  const fullRange = { from: "2025-01-01", to: "2026-11-21" };
  render(
    <RangeControls
      range={fullRange}
      fullRange={fullRange}
      isPending
      onRangeChange={onRangeChange}
    />,
  );

  expect(screen.getByLabelText("読み込み中")).toBeInTheDocument();
  for (const name of ["1日", "1ヶ月", "1年", /全期間/u]) {
    fireEvent.click(screen.getByRole("button", { name }));
  }
  expect(onRangeChange).not.toHaveBeenCalled();
});
