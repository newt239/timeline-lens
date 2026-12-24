import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { RangeControls } from "#/components/range-controls";

afterEach(cleanup);

test("読み込み中は期間のボタンを押せず、ボタンの中身も変わらない", () => {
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

  for (const name of ["1日", "1ヶ月", "1年", "全期間"]) {
    const button = screen.getByRole("button", { name });
    expect(button.innerHTML).toBe(name);
    fireEvent.click(button);
  }
  expect(onRangeChange).not.toHaveBeenCalled();
});
