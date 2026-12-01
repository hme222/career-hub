export type HeaderLink = { href: string; label: string };

/** The owner hub's header links (local mode). "My hub" comes first because only the first link shows on phones. */
export const OWNER_LINKS: HeaderLink[] = [
  { href: "/dashboard", label: "My hub" },
  { href: "/jobs", label: "Open roles" },
  { href: "/#mission", label: "Mission" },
  { href: "/#beliefs", label: "Beliefs" },
];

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
