import "server-only";
import { execFile } from "node:child_process";

/**
 * Runs Hillary's own build_role_resumes.py for one job id: `python3 -I build_role_resumes.py <id>` with cwd set to
 * application-docs. execFile, so there is no shell, and the id must be letters and digits. The script is never edited.
 */

export type RunResult = { ok: true; stdout: string } | { ok: false; reason: string };

/** First stderr line, or the last one for a Python traceback, with folder paths cut down to file names. */
export function cleanReason(stderr: string): string {
  const lines = stderr.split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return "The resume script stopped without a message.";
  const line = /^Traceback\b/.test(lines[0]) ? lines[lines.length - 1] : lines[0];
  return line.replace(/(?<![\w.])(?:\/[^\s/:'"]+)*\/([^\s/:'"]+)/g, "$1").slice(0, 200);
}

export function runResumeScript(a: { cwd: string; jobId: string }): Promise<RunResult> {
  if (!/^[A-Za-z0-9]+$/.test(a.jobId)) return Promise.resolve({ ok: false, reason: "The job id was not safe to pass to the resume script." });
  return new Promise((resolve) => {
    execFile("python3", ["-I", "build_role_resumes.py", a.jobId], { cwd: a.cwd, timeout: 60_000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      if (!err) return resolve({ ok: true, stdout: String(stdout) });
      const e = err as NodeJS.ErrnoException & { killed?: boolean };
      if (e.code === "ENOENT") return resolve({ ok: false, reason: "python3 was not found on this Mac." });
      if (e.killed) return resolve({ ok: false, reason: "The resume script took too long and was stopped." });
      resolve({ ok: false, reason: cleanReason(String(stderr)) });
    });
  });
}
