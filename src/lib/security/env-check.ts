/** Flags a weak SESSION_SECRET without ever echoing it. */
export function checkSessionSecret(secret: string | undefined): { ok: boolean; reason?: string } {
  if (!secret) return { ok: false, reason: "SESSION_SECRET is not set." };
  if (secret.length < 32) return { ok: false, reason: "SESSION_SECRET is shorter than 32 characters." };
  if (new Set(secret).size < 12) {
    return { ok: false, reason: "SESSION_SECRET looks like a repeated placeholder." };
  }
  return { ok: true };
}
