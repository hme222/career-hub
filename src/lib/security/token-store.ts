import { execFile } from "node:child_process";
import { promisify } from "node:util";

/**
 * Stores the Google refresh token in the macOS Keychain instead of a file.
 *
 * Tradeoff, accepted for a single-user Mac: `security -w` receives the token
 * as an argument, so it is briefly visible in this machine's process list.
 */

export type Runner = (cmd: string, args: string[]) => Promise<{ stdout: string }>;

const SERVICE = "career-hub-google-refresh-token";
const ACCOUNT = "owner";
const NOT_FOUND = 44;

const execFileAsync = promisify(execFile);
const defaultRunner: Runner = async (cmd, args) => {
  const { stdout } = await execFileAsync(cmd, args);
  return { stdout };
};

export async function saveRefreshToken(token: string, run: Runner = defaultRunner): Promise<void> {
  await run("security", ["add-generic-password", "-U", "-s", SERVICE, "-a", ACCOUNT, "-w", token]);
}

export async function loadRefreshToken(run: Runner = defaultRunner): Promise<string | null> {
  try {
    const { stdout } = await run("security", [
      "find-generic-password", "-s", SERVICE, "-a", ACCOUNT, "-w",
    ]);
    return stdout.trim() || null;
  } catch (e) {
    if ((e as { code?: number }).code === NOT_FOUND) return null;
    throw e;
  }
}
