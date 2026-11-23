/**
 * The hosted deployment's own origin, from NEXT_PUBLIC_SITE_URL. Redirect
 * targets are built from this, never from request headers. Returns null when
 * unset or not an http(s) URL.
 */
export function siteUrl(): URL | null {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return new URL(url.origin);
  } catch {
    return null;
  }
}
