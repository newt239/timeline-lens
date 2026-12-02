import type { ComponentProps } from "react";

import { Button, DateField, DateRangePicker, Label, RangeCalendar, Tabs } from "@heroui/react";
import { parseDate } from "@internationalized/date";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";

import type { Granularity } from "#/lib/date";
import type { DateRange } from "#/lib/timeline/stats";

type Props = {
  range: DateRange;
  fullRange: DateRange;
  granularity?: Granularity;
  onRangeChange: (range: DateRange) => void;
  onGranularityChange?: (granularity: Granularity) => void;
};

const GRANULARITIES: { id: Granularity; label: string }[] = [
  { id: "day", label: "日" },
  { id: "week", label: "週" },
  { id: "month", label: "月" },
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

const isGranularity = (value: unknown): value is Granularity =>
  value === "day" || value === "week" || value === "month";

export const RangeControls = ({
  range,
  fullRange,
  granularity,
  onRangeChange,
  onGranularityChange,
}: Props) => {
  const isFull = range.from === fullRange.from && range.to === fullRange.to;
  return (
    <section aria-label="表示する期間" className="flex flex-wrap items-end gap-x-3 gap-y-2">
      <DateRangePicker
        className="w-full sm:w-80"
        value={{ end: parseDate(range.to), start: parseDate(range.from) }}
        minValue={parseDate(fullRange.from)}
        maxValue={parseDate(fullRange.to)}
        onChange={(value) => {
          if (value) {
            onRangeChange({ from: value.start.toString(), to: value.end.toString() });
          }
        }}
      >
        <Label className="text-sm font-bold">期間</Label>
        <DateField.Group fullWidth>
          <DateField.Input slot="start">{renderSegment}</DateField.Input>
          <DateRangePicker.RangeSeparator>〜</DateRangePicker.RangeSeparator>
          <DateField.Input slot="end">{renderSegment}</DateField.Input>
          <DateField.Suffix>
            <DateRangePicker.Trigger>
              <DateRangePicker.TriggerIndicator />
            </DateRangePicker.Trigger>
          </DateField.Suffix>
        </DateField.Group>
        <DateRangePicker.Popover>
          <RangeCalendar aria-label="期間">
            <RangeCalendar.Header>
              <RangeCalendar.YearPickerTrigger>
                <RangeCalendar.YearPickerTriggerHeading />
                <RangeCalendar.YearPickerTriggerIndicator />
              </RangeCalendar.YearPickerTrigger>
              <RangeCalendar.NavButton slot="previous" />
              <RangeCalendar.NavButton slot="next" />
            </RangeCalendar.Header>
            <RangeCalendar.Grid>
              <RangeCalendar.GridHeader>
                {(day) => <RangeCalendar.HeaderCell>{day}</RangeCalendar.HeaderCell>}
              </RangeCalendar.GridHeader>
              <RangeCalendar.GridBody>
                {(date) => <RangeCalendar.Cell date={date} />}
              </RangeCalendar.GridBody>
            </RangeCalendar.Grid>
            <RangeCalendar.YearPickerGrid>
              <RangeCalendar.YearPickerGridBody>
                {({ year }) => <RangeCalendar.YearPickerCell year={year} />}
              </RangeCalendar.YearPickerGridBody>
            </RangeCalendar.YearPickerGrid>
          </RangeCalendar>
        </DateRangePicker.Popover>
      </DateRangePicker>
      {granularity && onGranularityChange && (
        <Tabs
          selectedKey={granularity}
          onSelectionChange={(key) => {
            if (isGranularity(key)) {
              onGranularityChange(key);
            }
          }}
        >
          <Tabs.ListContainer>
            <Tabs.List aria-label="集計単位">
              {GRANULARITIES.map((item) => (
                <Tabs.Tab key={item.id} id={item.id} className="px-5 font-bold">
                  {item.label}
                  <Tabs.Indicator />
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs.ListContainer>
        </Tabs>
      )}
      <Button
        variant="ghost"
        isDisabled={isFull}
        onPress={() => {
          onRangeChange(fullRange);
        }}
      >
        <ArrowCounterClockwiseIcon aria-hidden weight="bold" />
        全期間
      </Button>
    </section>
  );
};
