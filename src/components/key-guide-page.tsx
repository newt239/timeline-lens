import { Card } from "@heroui/react";
import { ArrowLeftIcon, MapTrifoldIcon } from "@phosphor-icons/react";

import { SiteFooter } from "#/components/site-footer";
import { KEY_SECTIONS } from "#/lib/timeline/key-guide";

export const KeyGuidePage = () => (
  <div className="min-h-dvh">
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4">
      <a href="/" className="flex items-center gap-2 text-lg font-bold">
        <MapTrifoldIcon aria-hidden className="size-6 text-accent" weight="fill" />
        Timeline Lens
      </a>
      <a href="/" className="flex items-center gap-1.5 text-sm font-bold hover:text-accent">
        <ArrowLeftIcon aria-hidden weight="bold" />
        戻る
      </a>
    </header>
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pb-16">
      <h1 className="text-3xl font-bold sm:text-4xl">キーの解説</h1>
      <nav aria-label="形式" className="flex flex-wrap gap-2">
        {KEY_SECTIONS.map((section) => (
          <a
            key={section.id}
            href={`#${section.id}`}
            className="rounded-full bg-accent-soft px-4 py-1.5 font-mono text-sm font-bold text-accent-soft-foreground"
          >
            {section.title}
          </a>
        ))}
      </nav>
      {KEY_SECTIONS.map((section) => (
        <Card key={section.id} id={section.id} className="scroll-mt-4">
          <Card.Header className="flex flex-col items-start gap-1">
            <Card.Title className="font-mono text-2xl font-bold">{section.title}</Card.Title>
            <p className="text-sm font-bold">{section.source}</p>
          </Card.Header>
          <Card.Content>
            <div role="table" aria-label={section.title} className="flex flex-col">
              <div
                role="row"
                className="hidden border-b border-default pb-2 text-sm font-bold sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_minmax(0,2fr)] sm:gap-4"
              >
                <span role="columnheader">キー</span>
                <span role="columnheader">内容</span>
                <span role="columnheader">例</span>
              </div>
              {section.rows.map((row) => (
                <div
                  key={row.key}
                  role="row"
                  className="grid gap-1 border-b border-default py-3 last:border-b-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_minmax(0,2fr)] sm:gap-4"
                >
                  <code role="cell" className="font-mono text-sm font-bold break-all">
                    {row.key}
                  </code>
                  <span role="cell" className="text-sm">
                    {row.description}
                  </span>
                  <code role="cell" className="font-mono text-xs break-all sm:text-sm">
                    {row.example ?? ""}
                  </code>
                </div>
              ))}
            </div>
          </Card.Content>
        </Card>
      ))}
    </main>
    <SiteFooter />
  </div>
);
