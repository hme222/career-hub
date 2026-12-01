import "server-only";
import path from "node:path";

const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

/**
 * One file name under a fixed folder. The name must be a plain safe name (no separators, no dot-only or
 * hidden names), and the resolved path must still sit inside the folder, so nothing can be written elsewhere.
 */
export function resolveInside(root: string, name: string): string {
  if (!SAFE_NAME.test(name) || name === "." || name === "..") throw new Error("Unsafe file name.");
  const base = path.resolve(root);
  const full = path.resolve(base, name);
  if (path.dirname(full) !== base) throw new Error("Path leaves its folder.");
  return full;
}
