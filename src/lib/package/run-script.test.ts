import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanReason, runResumeScript } from "./run-script";

vi.mock("server-only", () => ({}));

describe("cleanReason", () => {
  it("takes the first stderr line and drops folder paths", () => {
    expect(cleanReason("9D0E0B899C.json: file must end with _x\nmore")).toBe("9D0E0B899C.json: file must end with _x");
    expect(cleanReason("Missing /Users/me/Documents/career-hub/.data/profile-facts.json. Run it.")).toBe("Missing profile-facts.json. Run it.");
  });
  it("uses the last line of a traceback, since the first says nothing", () => {
    expect(cleanReason("Traceback (most recent call last):\n  File \"/a/b.py\", line 3\nModuleNotFoundError: No module named 'docx'")).toBe("ModuleNotFoundError: No module named 'docx'");
  });
  it("has a plain fallback and a length cap", () => {
    expect(cleanReason("")).toBe("The resume script stopped without a message.");
    expect(cleanReason("x".repeat(500)).length).toBeLessThanOrEqual(200);
  });
});

describe("runResumeScript", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "run-script-test-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("runs python3 -I build_role_resumes.py <id> with cwd set, without a shell", async () => {
    await writeFile(path.join(dir, "build_role_resumes.py"), "import sys, os\nprint('wrote ' + os.getcwd() + '/' + sys.argv[1] + '_Resume.docx')\n");
    const r = await runResumeScript({ cwd: dir, jobId: "9D0E0B899C" });
    expect(r.ok && r.stdout).toContain("9D0E0B899C_Resume.docx");
  });

  it("returns the cleaned first stderr line when the script exits non-zero", async () => {
    await writeFile(path.join(dir, "build_role_resumes.py"), "import sys\nsys.exit('Unknown job ID x. Known: a')\n");
    const r = await runResumeScript({ cwd: dir, jobId: "x1234" });
    expect(r).toEqual({ ok: false, reason: "Unknown job ID x. Known: a" });
  });

  it("refuses a job id that is not letters and digits, before running anything", async () => {
    const r = await runResumeScript({ cwd: dir, jobId: "1; rm -rf /" });
    expect(r.ok).toBe(false);
  });
});
