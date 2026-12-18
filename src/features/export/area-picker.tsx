import { useState } from "react";

import { Button, Checkbox, Disclosure, DisclosureGroup, SearchField } from "@heroui/react";

import { toggleArea } from "#/features/export/area-filter";

import type { PrefectureNode } from "#/features/export/area-filter";

import type { Key } from "react-aria-components";

type Props = {
  tree: PrefectureNode[];
  total: number;
  selected: string[];
  onChange: (next: string[]) => void;
};

const COUNT_CLASS = "ml-auto pl-3 text-sm font-bold tabular-nums";

export const AreaPicker = ({ tree, total, selected, onChange }: Props) => {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<Key>>(() => new Set());
  const selectedSet = new Set(selected);
  const keyword = query.trim();
  const shown = keyword
    ? tree.flatMap((prefecture) => {
        if (prefecture.name.includes(keyword)) {
          return [prefecture];
        }
        const municipalities = prefecture.municipalities.filter((municipality) =>
          municipality.name.includes(keyword),
        );
        return municipalities.length > 0 ? [{ ...prefecture, municipalities }] : [];
      })
    : tree;
  const toggle = (code: string, isSelected: boolean) => {
    onChange(toggleArea(selected, tree, code, isSelected));
  };

  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="sr-only">エリア</legend>
      <SearchField aria-label="都道府県・市区町村を検索" value={query} onChange={setQuery}>
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input placeholder="都道府県・市区町村を検索" />
          <SearchField.ClearButton />
        </SearchField.Group>
      </SearchField>
      <div className="h-80 overflow-y-auto rounded-2xl border border-default p-2">
        <Checkbox
          className="w-full py-1.5 pr-10"
          isSelected={selected.length === 0}
          onChange={() => {
            onChange([]);
          }}
        >
          <Checkbox.Content className="flex w-full items-center">
            <Checkbox.Control>
              <Checkbox.Indicator />
            </Checkbox.Control>
            <span className="font-bold">すべて</span>
            <span className={COUNT_CLASS}>{total.toLocaleString("ja-JP")}</span>
          </Checkbox.Content>
        </Checkbox>
        {tree.length === 0 ? (
          <p className="py-2 font-bold">この期間に訪問記録がありません</p>
        ) : shown.length === 0 ? (
          <p className="py-2 font-bold">一致する都道府県・市区町村がありません</p>
        ) : (
          <DisclosureGroup
            allowsMultipleExpanded
            expandedKeys={keyword ? new Set(shown.map((prefecture) => prefecture.code)) : expanded}
            onExpandedChange={setExpanded}
          >
            {shown.map((prefecture) => {
              const isWhole = selectedSet.has(prefecture.code);
              const hasPartial = selected.some(
                (code) => code.length > 2 && code.startsWith(prefecture.code),
              );
              return (
                <Disclosure key={prefecture.code} id={prefecture.code}>
                  <div className="flex items-center gap-1">
                    <Checkbox
                      className="flex-1 py-1.5"
                      isSelected={isWhole}
                      isIndeterminate={!isWhole && hasPartial}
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
          </DisclosureGroup>
        )}
      </div>
    </fieldset>
  );
};
