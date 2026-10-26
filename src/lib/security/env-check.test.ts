import { describe, expect, it } from "vitest";
import { checkSessionSecret } from "./env-check";

describe("checkSessionSecret", () => {
  it("fails when the secret is absent", () => {
    expect(checkSessionSecret(undefined).ok).toBe(false);
  });
  it("fails when too short", () => {
    expect(checkSessionSecret("short").ok).toBe(false);
  });
  it("fails for a repeated placeholder", () => {
    expect(checkSessionSecret("changeme".repeat(5)).ok).toBe(false);
  });
  it("passes a 43-character random value", () => {
    expect(checkSessionSecret("Xk2m9Qv7TgPzL4wRyN8bC1dHsJ6eUaF3oIqVtMnYpKc").ok).toBe(true);
  });
  it("never echoes the secret in its reason", () => {
    const secret = "changeme".repeat(5);
    expect(checkSessionSecret(secret).reason ?? "").not.toContain(secret);
  });
});
