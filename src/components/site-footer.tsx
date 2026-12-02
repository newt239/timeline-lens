const LINK_CLASS = "font-bold underline underline-offset-4 hover:text-accent";

export const SiteFooter = () => (
  <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-default px-4 py-6 text-sm">
    <nav aria-label="フッター" className="flex flex-wrap gap-x-5 gap-y-2">
      <a className={LINK_CLASS} href="/keys">
        キーの解説
      </a>
      <a
        className={LINK_CLASS}
        href="https://github.com/newt239/timeline-lens"
        rel="noreferrer"
        target="_blank"
      >
        GitHub
      </a>
    </nav>
    <p>
      &copy; {new Date().getFullYear()}{" "}
      <a className={LINK_CLASS} href="https://x.com/newt239" rel="noreferrer" target="_blank">
        newt239
      </a>
    </p>
  </footer>
);
