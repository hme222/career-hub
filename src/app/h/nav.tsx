"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/h", label: "Home" },
  { href: "/h/profile", label: "Profile" },
  { href: "/h/jobs", label: "Jobs" },
  { href: "/h/check", label: "Fit check" },
  { href: "/h/chat", label: "Ask your hub" },
];

function Links({ path }: { path: string | null }) {
  return (
    <nav aria-label="Your hub" className="mx-auto w-full max-w-5xl px-4 pt-6 sm:px-8">
      <ul className="glass flex flex-wrap items-center gap-1 rounded-3xl p-1.5 text-sm">
        {ITEMS.map((item) => {
          const current = path !== null && (item.href === "/h" ? path === "/h" : path === item.href || path.startsWith(`${item.href}/`));
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={`rounded-full px-3.5 py-1.5 transition-colors hover:bg-foreground/5 ${current ? "bg-foreground/10 font-semibold underline decoration-2 underline-offset-4" : "text-muted"}`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Section links for a friend's hub. The current section is marked with aria-current and an underline, not colour alone. */
export function HubNav() {
  return <Links path={usePathname()} />;
}

/** The same links without the current-page mark: the shell shows this until the path is known. */
export function HubNavFallback() {
  return <Links path={null} />;
}
