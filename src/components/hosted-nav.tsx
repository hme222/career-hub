"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HOSTED_LINKS, showHostedControls } from "./header-links";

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

/**
 * The hosted header's links and Sign out button. The current section is marked with aria-current and
 * an underline, not colour alone. Nothing renders on signed-out pages such as /sign-in.
 */
export function HostedControls({ signOut }: { signOut: () => Promise<void> }) {
  const path = usePathname();
  if (!showHostedControls(path)) return null;
  return (
    <div className="flex min-w-0 items-center gap-1">
      <Links path={path} />
      <form action={signOut}>
        <button type="submit" className="whitespace-nowrap rounded-full px-3 py-1.5 text-sm text-muted transition-colors hover:bg-foreground/5 hover:text-foreground">
          Sign out
        </button>
      </form>
    </div>
  );
}
