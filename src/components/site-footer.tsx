import Link from "next/link";
import { Sparkle } from "@/components/sparkle";
import { missionReady, siteConfig } from "@/content/site";

export async function SiteFooter() {
  // Cache Components disallows reading the current time during prerender,
  // so the footer (and its year) is cached instead of computed per request.
  "use cache";

  return (
    <footer className="mt-24 px-3 pb-6 sm:px-6">
      <div className="glass mx-auto flex w-full max-w-6xl flex-col gap-3 rounded-3xl px-6 py-5 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2">
          <Sparkle size={10} color="var(--pink)" duration={4} />© {new Date().getFullYear()}{" "}
          {siteConfig.name}. {siteConfig.tagline}
        </p>
        <ul className="flex gap-5">
          <li>
            <Link href="/jobs" className="hover:text-foreground">
              Open roles
            </Link>
          </li>
          {missionReady ? (
            <li>
              <Link href="/#mission" className="hover:text-foreground">
                Mission
              </Link>
            </li>
          ) : null}
        </ul>
      </div>
    </footer>
  );
}
