import type { ComponentProps } from "react";

import { Calendar, DateField, DatePicker, Label } from "@heroui/react";
import { parseDate } from "@internationalized/date";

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

type Props = {
  label: string;
  value: string;
  min: string;
  max: string;
  onChange: (value: string) => void;
};

export const DateKeyPicker = ({ label, value, min, max, onChange }: Props) => (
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
