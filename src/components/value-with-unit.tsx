import type { ValueUnit } from "#/lib/date";

type Props = {
  parts: ValueUnit[];
  valueClassName: string;
  unitClassName: string;
};

export const ValueWithUnit = ({ parts, valueClassName, unitClassName }: Props) => (
  <span className="inline-flex flex-wrap items-baseline gap-x-1 tabular-nums">
    {parts.map((part) => (
      <span key={part.unit} className="inline-flex items-baseline gap-0.5 whitespace-nowrap">
        <span className={valueClassName}>{part.value}</span>
        <span className={unitClassName}>{part.unit}</span>
      </span>
    ))}
  </span>
);
