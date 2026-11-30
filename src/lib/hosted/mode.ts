/** True only on the hosted deployment (HUB_MODE=hosted); the local owner hub leaves it unset. */
export function isHosted(): boolean {
  return process.env.HUB_MODE === "hosted";
}

/**
 * Which hub this server is:
 * - "hosted": HUB_MODE is exactly "hosted".
 * - "owner": HUB_MODE is unset or the empty string (the local owner hub, unchanged).
 * - "misconfigured": any other value, such as a typo ("Hosted", "hosted ", "local"). The proxy then serves
 *   nothing but static assets, so a deployment with a mistyped mode never falls back to the owner routes.
 */
export type HubMode = "hosted" | "owner" | "misconfigured";

export function hubMode(): HubMode {
  const v = process.env.HUB_MODE;
  if (v === "hosted") return "hosted";
  if (v === undefined || v === "") return "owner";
  return "misconfigured";
}
