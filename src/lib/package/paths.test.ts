import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { resolveInside } from "./paths";

vi.mock("server-only", () => ({}));

describe("resolveInside", () => {
  const root = path.join("/tmp", "docs", "packets");
  it("joins a safe file name under the root", () => {
    expect(resolveInside(root, "bask-9d0e.md")).toBe(path.join(root, "bask-9d0e.md"));
  });
  it("rejects anything that could leave the root", () => {
    for (const bad of ["../x.md", "a/b.md", "a\\b.md", "/etc/passwd", "", ".", "..", ".hidden", "x\0.md", "a b.md"]) {
      expect(() => resolveInside(root, bad), bad).toThrow();
    }
  });
});
