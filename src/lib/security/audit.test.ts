import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { logToolCall, readAudit } from "./audit";

let file: string;
beforeEach(async () => {
  file = path.join(await mkdtemp(path.join(tmpdir(), "audit-")), "audit.log");
});

describe("audit log", () => {
  it("round-trips a call with a timestamp", async () => {
    await logToolCall({ tool: "match_form_fields", fields: ["First Name", "Email"], domain: "acme.com", outcome: "ok" }, file);
    const [e] = await readAudit(10, file);
    expect(e).toMatchObject({ tool: "match_form_fields", fields: ["First Name", "Email"], domain: "acme.com", outcome: "ok" });
    expect(new Date(e.at).toString()).not.toBe("Invalid Date");
  });

  it("writes the file with mode 0600", async () => {
    await logToolCall({ tool: "x", outcome: "ok" }, file);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
  });

  it("redacts over-long and multi-line labels and keeps one line per call (Review Focus 5)", async () => {
    await logToolCall(
      { tool: "match_form_fields", fields: ["x".repeat(100_000), 'a\n{"tool":"forged","outcome":"ok"}', "Email"], outcome: "ok" },
      file,
    );
    const raw = await readFile(file, "utf8");
    expect(raw.trimEnd().split("\n")).toHaveLength(1);
    const [e] = await readAudit(10, file);
    expect(e.fields).toEqual(["[redacted-label]", "[redacted-label]", "Email"]);
    expect(raw).not.toContain("forged");
  });

  it("sanitizes the tool name and domain", async () => {
    await logToolCall({ tool: "bad tool\nname", domain: "d".repeat(1000), outcome: "blocked" }, file);
    const [e] = await readAudit(10, file);
    expect(e.tool).toBe("invalid-tool-name");
    expect(e.domain?.length).toBeLessThanOrEqual(253);
  });

  it("keeps 50 concurrent appends as 50 valid lines", async () => {
    await Promise.all(Array.from({ length: 50 }, (_, i) => logToolCall({ tool: "t", fields: [`f${i}`], outcome: "ok" }, file)));
    const lines = (await readFile(file, "utf8")).trimEnd().split("\n");
    expect(lines).toHaveLength(50);
    for (const l of lines) expect(() => JSON.parse(l)).not.toThrow();
  });

  it("returns only the latest entries up to the limit and skips damaged lines", async () => {
    for (let i = 0; i < 5; i++) await logToolCall({ tool: "t", fields: [`f${i}`], outcome: "ok" }, file);
    const { appendFile } = await import("node:fs/promises");
    await appendFile(file, "not json\n");
    const got = await readAudit(2, file);
    expect(got.map((e) => e.fields?.[0])).toEqual(["f3", "f4"]);
  });

  it("returns an empty list when no log exists yet", async () => {
    expect(await readAudit(10, file)).toEqual([]);
  });
});
