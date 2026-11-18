import { mkdtemp, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { addProgram, clean, loadPrograms, matchesSchool, removeProgram, updateProgram } from "./store";

const tmp = async () => path.join(await mkdtemp(path.join(os.tmpdir(), "programs-")), "programs.json");

describe("programs store", () => {
  it("adds, updates and removes, keeping the file private", async () => {
    const f = await tmp();
    const p = await addProgram({ dates: [], school: "Pratt", program: "MS Information Experience Design", notes: "Ask about fee waiver" }, new Date("2026-11-18T00:00:00Z"), f);
    expect((await loadPrograms(f))[0].notes).toBe("Ask about fee waiver");
    expect(((await stat(f)).mode & 0o777).toString(8)).toBe("600");
    const u = await updateProgram(p.id, { stage: "applied", deadline: "2027-01-15" }, new Date("2026-11-19T00:00:00Z"), f);
    expect(u.stage).toBe("applied");
    expect(u.notes).toBe("Ask about fee waiver");
    expect(u.updatedAt).toBe("2026-11-19T00:00:00.000Z");
    await removeProgram(p.id, f);
    expect(await loadPrograms(f)).toEqual([]);
    expect(await readFile(f, "utf8")).toBe("[]");
  });
  it("rejects bad input", () => {
    expect(() => clean({ school: " " })).toThrow();
    expect(() => clean({ school: "X", deadline: "Jan 5" })).toThrow();
    expect(() => clean({ school: "X", url: "javascript:alert(1)" })).toThrow();
    expect(() => clean({ school: "X", stage: "bogus" as never })).toThrow();
  });
  it("matches a school to an email label", () => {
    expect(matchesSchool({ school: "School of Visual Arts" }, "SVA")).toBe(true);
    expect(matchesSchool({ school: "Bentley University" }, "Bentley")).toBe(true);
    expect(matchesSchool({ school: "Pratt Institute" }, "PRATT")).toBe(true);
    expect(matchesSchool({ school: "Pratt Institute" }, "CMU")).toBe(false);
  });
  it("throws for a missing id", async () => {
    await expect(updateProgram("nope", { notes: "x" }, new Date(), await tmp())).rejects.toThrow();
  });
});
