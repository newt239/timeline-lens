import { Checkbox } from "@heroui/react";

type Props = {
  keyPaths: string[];
  excludedKeys: string[];
  onChange: (next: string[]) => void;
};

export const KeyFilter = ({ keyPaths, excludedKeys, onChange }: Props) => (
  <fieldset className="flex min-w-0 flex-col gap-2">
    <legend className="sr-only">含めるキー</legend>
    <a href="/keys" className="self-end text-sm font-bold text-accent underline underline-offset-4">
      キーの解説
    </a>
    <div className="max-h-80 overflow-y-auto rounded-2xl border border-default p-3">
      {keyPaths.map((path) => {
        const depth = path.split(".").length - 1;
        const isParentExcluded = excludedKeys.some((key) => path.startsWith(`${key}.`));
        return (
          <Checkbox
            key={path}
            className="py-1"
            style={{ paddingLeft: `${depth * 1.25}rem` }}
            isSelected={!excludedKeys.includes(path)}
            isDisabled={isParentExcluded}
            onChange={(isSelected) => {
              onChange(
                isSelected ? excludedKeys.filter((key) => key !== path) : [...excludedKeys, path],
              );
            }}
          >
            <Checkbox.Content>
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
              <span className={`font-mono text-sm ${depth === 0 ? "font-bold" : ""}`}>
                {path === "root" ? "(配列)" : path.split(".").at(-1)}
              </span>
            </Checkbox.Content>
          </Checkbox>
        );
      })}
    </div>
  </fieldset>
);
