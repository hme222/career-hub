import { beliefsReady, missionReady } from "@/content/site";

export type HeaderLink = { href: string; label: string };

/**
 * The public header links (local mode). Visitors see these, so nothing owner-only belongs here: the owner's
 * "My hub" and "Edit my profile" links are on the home page, shown only when she is signed in. Mission and
 * Beliefs appear only once their copy is real (see src/content/site.ts).
 */
export function ownerLinks(ready = { mission: missionReady, beliefs: beliefsReady }): HeaderLink[] {
  return [
    { href: "/jobs", label: "Open roles" },
    ...(ready.mission ? [{ href: "/#mission", label: "Mission" }] : []),
    ...(ready.beliefs ? [{ href: "/#beliefs", label: "Beliefs" }] : []),
  ];
}
export const OWNER_LINKS: HeaderLink[] = ownerLinks();

/** The friends' hub header links (hosted mode). Owner-only routes 404 there, so none of them appear. */
export const HOSTED_LINKS: HeaderLink[] = [
  { href: "/h", label: "Home" },
  { href: "/h/profile", label: "Profile" },
  { href: "/h/jobs", label: "Jobs" },
  { href: "/h/check", label: "Check" },
  { href: "/h/chat", label: "Ask your hub" },
  { href: "/h/account", label: "Account" },
];

/** Signed-out pages (sign-in, auth callback) show only the brand. An unknown path (before hydration) shows nothing either. */
export function showHostedControls(path: string | null): boolean {
  if (path === null) return false;
  return !(path === "/sign-in" || path.startsWith("/sign-in/") || path === "/auth" || path.startsWith("/auth/"));
}

export function headerLinks(hosted: boolean): { links: HeaderLink[]; signOut: boolean } {
  return hosted ? { links: HOSTED_LINKS, signOut: true } : { links: OWNER_LINKS, signOut: false };
}
