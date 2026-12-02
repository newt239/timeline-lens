import type { ComponentProps } from "react";

import { Button, Calendar, DateField, DatePicker, Label } from "@heroui/react";
import { parseDate } from "@internationalized/date";

import { shortcutRange } from "#/lib/date";

import type { RangeShortcut } from "#/lib/date";
import type { DateRange } from "#/lib/timeline/stats";

type Props = {
  range: DateRange;
  fullRange: DateRange;
  onRangeChange: (range: DateRange) => void;
};

const SHORTCUTS: { id: RangeShortcut; label: string }[] = [
  { id: "day", label: "1日" },
  { id: "month", label: "1ヶ月" },
  { id: "year", label: "1年" },
];

type DateSegment = ComponentProps<typeof DateField.Segment>["segment"];

const SEGMENT_UNITS: Partial<Record<DateSegment["type"], string>> = {
  day: "日",
  month: "月",
  year: "年",
};

const renderSegment = (segment: DateSegment) => {
  if (segment.type === "literal") {
    return <span aria-hidden />;
  }
  const unit = SEGMENT_UNITS[segment.type];
  return (
    <span className="inline-flex items-baseline">
      <DateField.Segment segment={segment} />
      {unit && <span aria-hidden>{unit}</span>}
    </span>
  );
};

type DateKeyPickerProps = {
  label: string;
  value: string;
  min: string;
  max: string;
  onChange: (value: string) => void;
};

const DateKeyPicker = ({ label, value, min, max, onChange }: DateKeyPickerProps) => (
  <DatePicker
    className="w-full min-w-0 sm:w-52"
    value={parseDate(value)}
    minValue={parseDate(min)}
    maxValue={parseDate(max)}
    onChange={(next) => {
      if (next) {
        onChange(next.toString());
      }
    }}
  >
    <Label className="text-sm font-bold">{label}</Label>
    <DateField.Group fullWidth>
      <DateField.Input>{renderSegment}</DateField.Input>
      <DateField.Suffix>
        <DatePicker.Trigger>
          <DatePicker.TriggerIndicator />
        </DatePicker.Trigger>
      </DateField.Suffix>
    </DateField.Group>
    <DatePicker.Popover>
      <Calendar aria-label={label}>
        <Calendar.Header>
          <Calendar.YearPickerTrigger>
            <Calendar.YearPickerTriggerHeading />
            <Calendar.YearPickerTriggerIndicator />
          </Calendar.YearPickerTrigger>
          <Calendar.NavButton slot="previous" />
          <Calendar.NavButton slot="next" />
        </Calendar.Header>
        <Calendar.Grid>
          <Calendar.GridHeader>
            {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
          </Calendar.GridHeader>
          <Calendar.GridBody>{(date) => <Calendar.Cell date={date} />}</Calendar.GridBody>
        </Calendar.Grid>
        <Calendar.YearPickerGrid>
          <Calendar.YearPickerGridBody>
            {({ year }) => <Calendar.YearPickerCell year={year} />}
          </Calendar.YearPickerGridBody>
        </Calendar.YearPickerGrid>
      </Calendar>
    </DatePicker.Popover>
  </DatePicker>
);

const isSameRange = (a: DateRange, b: DateRange) => a.from === b.from && a.to === b.to;

export const RangeControls = ({ range, fullRange, onRangeChange }: Props) => {
  const options = [
    ...SHORTCUTS.map((shortcut) => ({
      id: shortcut.id,
      label: shortcut.label,
      target: shortcutRange(fullRange.from, fullRange.to, shortcut.id),
    })),
    { id: "all", label: "全期間", target: fullRange },
  ];
  const activeId = options.find((option) => isSameRange(range, option.target))?.id;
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
            onPress={() => {
              onRangeChange(option.target);
            }}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </section>
  );
};
