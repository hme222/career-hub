/** True only on the hosted deployment (HUB_MODE=hosted); the local owner hub leaves it unset. */
export function isHosted(): boolean {
  return process.env.HUB_MODE === "hosted";
}
