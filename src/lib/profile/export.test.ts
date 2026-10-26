import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { exportStandardFacts, writeStandardFacts } from "./export";
import { buildSeedProfile } from "./seed";

const filled = () => ({
  ...buildSeedProfile(),
  owner: {
    streetAddress: "1 Private Lane",
    postalCode: "10001",
    workAuthorization: "US citizen",
    needsSponsorship: "No",
    salaryExpectation: "123456",
    startDate: "2 weeks",
  },
});

describe("exportStandardFacts", () => {
  it("contains exactly the six standard keys", () => {
    expect(Object.keys(exportStandardFacts(filled())).sort()).toEqual(
      ["city", "email", "fullName", "linkedinUrl", "phone", "portfolioUrl"],
    );
  });

  it("contains none of the private values", () => {
    const json = JSON.stringify(exportStandardFacts(filled()));
    for (const v of ["1 Private Lane", "10001", "US citizen", "123456", "2 weeks"]) {
      expect(json).not.toContain(v);
    }
  });
});

describe("writeStandardFacts", () => {
  it("writes a 0600 JSON file", async () => {
    const file = path.join(await mkdtemp(path.join(tmpdir(), "facts-")), "profile-facts.json");
    await writeStandardFacts(filled(), file);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect(JSON.parse(await readFile(file, "utf8")).fullName).toBe("Hillary Esposito");
  });
});
