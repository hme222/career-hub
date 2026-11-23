import { afterEach, describe, expect, it, vi } from "vitest";
import { isHosted } from "./mode";

afterEach(() => vi.unstubAllEnvs());

describe("isHosted", () => {
  it("is true only when HUB_MODE is exactly hosted", () => {
    vi.stubEnv("HUB_MODE", "hosted");
    expect(isHosted()).toBe(true);
  });
  it("is false when empty, local, or a different casing", () => {
    vi.stubEnv("HUB_MODE", "");
    expect(isHosted()).toBe(false);
    vi.stubEnv("HUB_MODE", "local");
    expect(isHosted()).toBe(false);
    vi.stubEnv("HUB_MODE", "Hosted");
    expect(isHosted()).toBe(false);
  });
});
