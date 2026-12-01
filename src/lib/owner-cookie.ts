/**
 * The owner's session cookie name. Kept apart from src/lib/dashboard/session.ts so the site header (which the
 * hosted build also loads) can tell "signed in" from "signed out" without importing owner-only code.
 */
export const OWNER_SESSION_COOKIE = "hub_session";
