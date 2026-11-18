"use client";

import { useEffect, useState } from "react";

export type SideMenuItem = {
  /** An element id on this page, or a path starting with "/" to another page. */
  target: string;
  label: string;
  emoji?: string;
  /** A small number shown at the end, such as how many things need you. */
  count?: number;
};

/**
 * A topic menu: pinned to the left on wide screens, a scrolling bar under the
 * header on narrow ones. Clicking a topic scrolls to it (and opens it if it is
 * a collapsed section); the topic in view is highlighted.
 */
export function SideMenu({ title, items }: { title: string; items: SideMenuItem[] }) {
  const ids = items.filter((i) => !i.target.startsWith("/")).map((i) => i.target);
  const [active, setActive] = useState(ids[0] ?? "");

  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => e !== null);
    if (!els.length) return;
    const seen = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.boundingClientRect.top : Number.POSITIVE_INFINITY);
        const top = [...seen.entries()].filter(([, t]) => t !== Number.POSITIVE_INFINITY).toSorted((a, b) => a[1] - b[1])[0];
        if (top) setActive(top[0]);
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
    // ids is derived from items on every render; the joined string is the stable key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join("|")]);

  function go(e: React.MouseEvent<HTMLAnchorElement>, target: string) {
    const el = document.getElementById(target);
    if (!el) return;
    e.preventDefault();
    if (el instanceof HTMLDetailsElement) el.open = true;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    history.replaceState(null, "", `#${target}`);
    setActive(target);
    if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
    el.focus({ preventScroll: true });
  }

  return (
    <nav aria-label={title} className="sticky top-[4.5rem] z-30 -mx-4 mb-6 px-4 sm:-mx-8 sm:px-8 lg:top-24 lg:z-10 lg:mx-0 lg:mb-0 lg:self-start lg:px-0">
      <p className="mb-2 hidden px-3 text-xs font-medium uppercase tracking-wide text-[var(--muted)] lg:block">{title}</p>
      <ul className="glass flex gap-1 overflow-x-auto rounded-full p-1.5 lg:flex-col lg:overflow-visible lg:rounded-3xl lg:p-2">
        {items.map((i) => {
          const on = !i.target.startsWith("/") && i.target === active;
          return (
            <li key={i.target} className="shrink-0">
              <a
                href={i.target.startsWith("/") ? i.target : `#${i.target}`}
                onClick={i.target.startsWith("/") ? undefined : (e) => go(e, i.target)}
                aria-current={on ? "location" : undefined}
                className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-sm transition-colors lg:rounded-2xl lg:py-2 ${on ? "bg-[var(--badge-lilac-bg)] font-medium text-[var(--badge-lilac-fg)]" : "text-[var(--muted)] hover:bg-foreground/5 hover:text-foreground"}`}
              >
                {i.emoji ? <span aria-hidden>{i.emoji}</span> : null}
                <span className="whitespace-nowrap">{i.label}</span>
                {i.count ? <span className="ml-auto rounded-full bg-[var(--badge-peach-bg)] px-1.5 text-xs text-[var(--badge-peach-fg)]">{i.count}</span> : null}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Menu on the left from the large breakpoint up, content beside it. */
export function WithSideMenu({ menu, children, wide = "max-w-6xl" }: { menu: React.ReactNode; children: React.ReactNode; wide?: string }) {
  return (
    <div className={`mx-auto ${wide} px-4 py-14 sm:px-8 sm:py-20 lg:grid lg:grid-cols-[12.5rem_minmax(0,1fr)] lg:gap-10`}>
      {menu}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
