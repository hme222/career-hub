"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HOSTED_LINKS } from "./header-links";

function Links({ path }: { path: string | null }) {
  return (
    <nav aria-label="Your hub">
      <ul className="flex items-center gap-1 overflow-x-auto text-sm">
        {HOSTED_LINKS.map((item) => {
          const current = path !== null && (item.href === "/h" ? path === "/h" : path === item.href || path.startsWith(`${item.href}/`));
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={`whitespace-nowrap rounded-full px-3 py-1.5 transition-colors hover:bg-foreground/5 ${current ? "bg-foreground/10 font-semibold underline decoration-2 underline-offset-4" : "text-muted"}`}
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
export function HostedNav() {
  return <Links path={usePathname()} />;
}

/** The same links without the current-page mark: the shell shows this until the path is known. */
export function HostedNavFallback() {
  return <Links path={null} />;
}
