import { Button, Checkbox, Disclosure } from "@heroui/react";

import { toggleArea } from "#/features/export/area-filter";

import type { PrefectureNode } from "#/features/export/area-filter";

type Props = {
  tree: PrefectureNode[];
  selected: string[];
  onChange: (next: string[]) => void;
};

const COUNT_CLASS = "ml-auto pl-3 text-sm font-bold tabular-nums";

export const AreaPicker = ({ tree, selected, onChange }: Props) => {
  const selectedSet = new Set(selected);
  const toggle = (code: string, isSelected: boolean) => {
    onChange(toggleArea(selected, tree, code, isSelected));
  };

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 flex w-full items-center justify-between gap-3 text-sm font-bold">
        エリア
        {selected.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            onPress={() => {
              onChange([]);
            }}
          >
            選択を解除
          </Button>
        )}
      </legend>
      {tree.length === 0 ? (
        <p className="font-bold">この期間に訪問記録がありません</p>
      ) : (
        <div className="max-h-96 overflow-y-auto rounded-2xl border border-default p-2">
          {tree.map((prefecture) => {
            const isWhole = selectedSet.has(prefecture.code);
            const selectedCount = prefecture.municipalities.filter((municipality) =>
              selectedSet.has(municipality.code),
            ).length;
            return (
              <Disclosure key={prefecture.code}>
                <div className="flex items-center gap-1">
                  <Checkbox
                    className="flex-1 py-1.5"
                    isSelected={isWhole}
                    isIndeterminate={!isWhole && selectedCount > 0}
                    onChange={(isSelected) => {
                      toggle(prefecture.code, isSelected);
                    }}
                  >
                    <Checkbox.Content className="flex w-full items-center">
                      <Checkbox.Control>
                        <Checkbox.Indicator />
                      </Checkbox.Control>
                      <span className="font-bold">{prefecture.name}</span>
                      <span className={COUNT_CLASS}>
                        {prefecture.count.toLocaleString("ja-JP")}
                      </span>
                    </Checkbox.Content>
                  </Checkbox>
                  <Disclosure.Heading>
                    <Button
                      slot="trigger"
                      size="sm"
                      variant="ghost"
                      isIconOnly
                      aria-label={`${prefecture.name}の市区町村`}
                    >
                      <Disclosure.Indicator />
                    </Button>
                  </Disclosure.Heading>
                </div>
                <Disclosure.Content>
                  <Disclosure.Body className="pb-2 pl-7">
                    {prefecture.municipalities.map((municipality) => (
                      <Checkbox
                        key={municipality.code}
                        className="w-full py-1 pr-10"
                        isSelected={isWhole || selectedSet.has(municipality.code)}
                        onChange={(isSelected) => {
                          toggle(municipality.code, isSelected);
                        }}
                      >
                        <Checkbox.Content className="flex w-full items-center">
                          <Checkbox.Control>
                            <Checkbox.Indicator />
                          </Checkbox.Control>
                          <span>{municipality.name}</span>
                          <span className={COUNT_CLASS}>
                            {municipality.count.toLocaleString("ja-JP")}
                          </span>
                        </Checkbox.Content>
                      </Checkbox>
                    ))}
                  </Disclosure.Body>
                </Disclosure.Content>
              </Disclosure>
            );
          })}
        </div>
      )}
      <p className="text-xs">出典: 国土交通省「国土数値情報（行政区域データ）」を加工して作成</p>
    </fieldset>
  );
};
