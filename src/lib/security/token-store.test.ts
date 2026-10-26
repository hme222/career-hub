import { describe, expect, it } from "vitest";
import { loadRefreshToken, saveRefreshToken, type Runner } from "./token-store";

describe("token store", () => {
  it("saves the token to the keychain with update flag, service and account", async () => {
    const calls: { cmd: string; args: string[] }[] = [];
    const run: Runner = async (cmd, args) => {
      calls.push({ cmd, args });
      return { stdout: "" };
    };
    await saveRefreshToken("abc", run);
    expect(calls).toHaveLength(1);
    expect(calls[0].cmd).toBe("security");
    expect(calls[0].args).toEqual([
      "add-generic-password", "-U",
      "-s", "career-hub-google-refresh-token",
      "-a", "owner",
      "-w", "abc",
    ]);
  });

  it("loads and trims the token", async () => {
    const run: Runner = async () => ({ stdout: "abc\n" });
    expect(await loadRefreshToken(run)).toBe("abc");
  });

  it("returns null when the keychain item is not found (exit code 44)", async () => {
    const run: Runner = async () => {
      throw Object.assign(new Error("not found"), { code: 44 });
    };
    expect(await loadRefreshToken(run)).toBeNull();
  });

  it("rethrows other keychain errors", async () => {
    const run: Runner = async () => {
      throw Object.assign(new Error("denied"), { code: 51 });
    };
    await expect(loadRefreshToken(run)).rejects.toThrow("denied");
  });
});
