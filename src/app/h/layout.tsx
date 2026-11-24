import type { Metadata } from "next";

export const metadata: Metadata = { title: "Your hub", robots: { index: false, follow: false } };

/** Static shell for a friend's hub. The section links and sign-out live in the site header; everything that reads the session lives in the pages, inside Suspense. */
export default function HubLayout({ children }: LayoutProps<"/h">) {
  return <div className="mx-auto w-full max-w-5xl px-4 pb-20 pt-8 sm:px-8">{children}</div>;
}
