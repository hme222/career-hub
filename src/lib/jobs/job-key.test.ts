import { describe, expect, it } from "vitest";
import { jobKey, slugify } from "./job-key";

const SAFE = /^[a-z0-9_-]+$/;

describe("slugify", () => {
  it("folds case, accents and punctuation to a safe ASCII slug", () => {
    expect(slugify("SOC Analyst (L2)")).toBe("soc-analyst-l2");
    expect(slugify("Zürich Réseau")).toBe("zurich-reseau");
    expect(slugify("  --Hello,   World!-- ")).toBe("hello-world");
  });
  it("reduces a non-Latin script to an empty slug", () => {
    expect(slugify("Программист")).toBe("");
  });
});

describe("jobKey", () => {
  it("builds company_title", () => {
    expect(jobKey({ company: "Acme Corp", title: "SOC Analyst (L2)" })).toBe("acme-corp_soc-analyst-l2");
  });

  it("never contains path or punctuation characters", () => {
    for (const [company, title] of [
      ["Deloitte", "Junior Cybersecurity Analyst (OT/IoT)"],
      ["Neverhack Estonia", "Penetration Tester / Red Teamer"],
      ["Ops Consulting, LLC", "Malware Analyst"],
    ]) {
      expect(jobKey({ company, title })).toMatch(SAFE);
    }
  });

  it("is the same for the same posting however it is cased or spaced", () => {
    expect(jobKey({ company: "ACME  corp", title: "Product   Designer" })).toBe(jobKey({ company: "acme-corp", title: "product designer" }));
  });

  it("caps long titles but keeps different long titles distinct and each one stable", () => {
    const base = "Senior Staff Principal Distinguished Product Design Lead for Healthcare Systems and Patient Experience";
    const a = jobKey({ company: "Acme", title: `${base} - Remote` });
    const b = jobKey({ company: "Acme", title: `${base} - Hybrid` });
    expect(a).not.toBe(b);
    expect(a).toBe(jobKey({ company: "Acme", title: `${base} - Remote` }));
    expect(a.length).toBeLessThanOrEqual(40 + 1 + 60 + 7);
    expect(a).toMatch(SAFE);
  });

  it("keeps different non-Latin postings apart, using the portal id from the URL when there is one", () => {
    const a = jobKey({ company: "Сбер AI", title: "Программист 1С", url: "https://x.example/vacancy/1234567" });
    const b = jobKey({ company: "Яндекс AI", title: "Аналитик 1С", url: "https://x.example/vacancy/7654321" });
    expect(a).not.toBe(b);
    expect(a).toMatch(SAFE);
    expect(a).toContain("1234567");
  });

  it("falls back to a hash of the original text when a non-Latin title has no URL id", () => {
    const a = jobKey({ company: "Acme", title: "Программист 1С" });
    const b = jobKey({ company: "Acme", title: "Аналитик 1С" });
    expect(a).not.toBe(b);
    expect(a).toMatch(SAFE);
  });

  it("does not treat Latin letters without an ASCII decomposition as lossy", () => {
    expect(jobKey({ company: "Ørsted", title: "Designer" })).toBe("rsted_designer");
  });

  it("always yields a non-empty safe key, even for empty input", () => {
    const k = jobKey({ company: "", title: "" });
    expect(k).toMatch(SAFE);
    expect(k.length).toBeGreaterThan(1);
    expect(jobKey({ company: "", title: "" })).toBe(k);
  });
});
