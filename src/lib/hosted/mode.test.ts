import { afterEach, describe, expect, it, vi } from "vitest";
import { hubMode, isHosted } from "./mode";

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

describe("hubMode", () => {
  it("is owner when HUB_MODE is unset or empty", () => {
    vi.stubEnv("HUB_MODE", undefined);
    expect(hubMode()).toBe("owner");
    vi.stubEnv("HUB_MODE", "");
    expect(hubMode()).toBe("owner");
  });
  it("is hosted only for exactly hosted", () => {
    vi.stubEnv("HUB_MODE", "hosted");
    expect(hubMode()).toBe("hosted");
  });
  it.each(["Hosted", "hosted ", "local", " ", "0"])("is misconfigured for %j", (v) => {
    vi.stubEnv("HUB_MODE", v);
    expect(hubMode()).toBe("misconfigured");
  });
});
