import { Button, Spinner } from "@heroui/react";

import { DateKeyPicker } from "#/components/date-key-picker";
import { shortcutRange } from "#/lib/date";

import type { DateRange } from "#/lib/date";

type Props = {
  range: DateRange;
  fullRange: DateRange;
  isPending: boolean;
  onRangeChange: (range: DateRange) => void;
};

export const RangeControls = ({ range, fullRange, isPending, onRangeChange }: Props) => {
  const options = [
    { id: "day", label: "1日", target: shortcutRange(fullRange, "day") },
    { id: "month", label: "1ヶ月", target: shortcutRange(fullRange, "month") },
    { id: "year", label: "1年", target: shortcutRange(fullRange, "year") },
    { id: "all", label: "全期間", target: fullRange },
  ];
  const activeId = options.find(
    ({ target }) => target.from === range.from && target.to === range.to,
  )?.id;
  return (
    <section aria-label="表示する期間" className="flex flex-wrap items-end gap-x-3 gap-y-3">
      <div className="grid w-full grid-cols-2 items-end gap-2 sm:flex sm:w-auto">
        <DateKeyPicker
          label="開始"
          value={range.from}
          min={fullRange.from}
          max={range.to}
          onChange={(from) => {
            onRangeChange({ from, to: range.to });
          }}
        />
        <span aria-hidden className="hidden pb-2.5 font-bold sm:inline">
          〜
        </span>
        <DateKeyPicker
          label="終了"
          value={range.to}
          min={range.from}
          max={fullRange.to}
          onChange={(to) => {
            onRangeChange({ from: range.from, to });
          }}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Button
            key={option.id}
            variant={option.id === activeId ? "primary" : "secondary"}
            aria-pressed={option.id === activeId}
            isPending={isPending && option.id === activeId}
            isDisabled={isPending && option.id !== activeId}
            onPress={() => {
              onRangeChange(option.target);
            }}
          >
            {isPending && option.id === activeId && (
              <Spinner size="sm" color="current" aria-label="読み込み中" />
            )}
            {option.label}
          </Button>
        ))}
      </div>
    </section>
  );
};
