import { Label, ListBox, Select } from "@heroui/react";

type Option<T extends string> = { id: T; label: string };

type Props<T extends string> = {
  label: string;
  value: T;
  options: Option<T>[];
  isDisabled?: boolean;
  onChange: (value: T) => void;
};

export const OptionSelect = <T extends string>({
  label,
  value,
  options,
  isDisabled,
  onChange,
}: Props<T>) => (
  <Select
    className="w-full"
    value={value}
    isDisabled={isDisabled}
    onChange={(key) => {
      const option = options.find((item) => item.id === key);
      if (option) {
        onChange(option.id);
      }
    }}
  >
    <Label className="text-sm font-bold">{label}</Label>
    <Select.Trigger>
      <Select.Value />
      <Select.Indicator />
    </Select.Trigger>
    <Select.Popover>
      <ListBox>
        {options.map((option) => (
          <ListBox.Item key={option.id} id={option.id} textValue={option.label}>
            {option.label}
            <ListBox.ItemIndicator />
          </ListBox.Item>
        ))}
      </ListBox>
    </Select.Popover>
  </Select>
);
