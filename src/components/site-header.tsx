import Link from "next/link";
import { Suspense } from "react";
import { signOutAction } from "@/lib/hosted/sign-out";
import { Sparkle } from "@/components/sparkle";
import { siteConfig } from "@/content/site";
import { isHosted } from "@/lib/hosted/mode";
import { headerLinks } from "./header-links";
import { HostedControls } from "./hosted-nav";
import { OwnerAccountButton, SignInButtonFallback } from "./owner-account-button";

export function SiteHeader() {
  const { links, signOut } = headerLinks(isHosted());
  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-6">
      <div className="glass mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-2 rounded-full pl-5 pr-3 sm:pr-4">
        <Link href={signOut ? "/h" : "/"} className="font-display flex shrink-0 items-center gap-2 text-lg font-medium tracking-tight">
          <Sparkle size={14} color="var(--accent)" duration={4.5} />
          {siteConfig.name}
        </Link>
        {signOut ? (
          <Suspense fallback={null}>
            <HostedControls signOut={signOutAction} />
          </Suspense>
        ) : (
          <nav aria-label="Primary" className="flex items-center gap-2">
            <ul className="flex items-center gap-1 text-sm">
              {links.map((item, i) => (
                <li key={item.href} className={i > 0 ? "hidden sm:block" : undefined}>
                  <Link
                    href={item.href}
                    className="rounded-full px-3 py-1.5 text-muted transition-colors hover:bg-foreground/5 hover:text-foreground"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
            <Suspense fallback={<SignInButtonFallback />}>
              <OwnerAccountButton />
            </Suspense>
          </nav>
        )}
      </div>
    </header>
  );
}
