import { describe, expect, it } from "vitest";
import { isPlausibleEmployerDomain, KNOWN_ATS_HOSTS, verifyApplyPage } from "./domain";

const ok = (url: string, employer = "acme.com") => verifyApplyPage(url, employer);

describe("verifyApplyPage: accepted", () => {
  it("accepts a known ATS host", () => {
    expect(ok("https://boards.greenhouse.io/acme/jobs/1").ok).toBe(true);
  });
  it("accepts the employer's own domain and subdomains", () => {
    expect(ok("https://acme.com/apply").ok).toBe(true);
    expect(ok("https://careers.acme.com/apply").ok).toBe(true);
  });
  it("accepts uppercase hosts and a trailing dot", () => {
    expect(ok("https://ACME.com./x").ok).toBe(true);
  });
  it("returns the host it checked", () => {
    expect(ok("https://careers.acme.com/apply").host).toBe("careers.acme.com");
  });
  it("lists the common ATS hosts", () => {
    for (const h of ["greenhouse.io", "lever.co", "myworkdayjobs.com", "ashbyhq.com", "wellfound.com"]) {
      expect(KNOWN_ATS_HOSTS).toContain(h);
    }
  });
});

describe("verifyApplyPage: rejected (Review Focus 2)", () => {
  const bad: [string, string][] = [
    ["userinfo trick", "https://boards.greenhouse.io@evil.com/x"],
    ["ats name as a subdomain of another host", "https://greenhouse.io.evil.com/x"],
    ["plain http", "http://acme.com/apply"],
    ["employer name as a subdomain of another host", "https://acme.com.evil.net"],
    ["punycode host", "https://xn--acme-9ua.com"],
    ["cyrillic look-alike letter", "https://аcme.com"],
    ["not a url", "not a url"],
    ["empty string", ""],
    ["javascript scheme", "javascript:alert(1)"],
    ["custom port", "https://acme.com:8443/apply"],
    ["ip address", "https://192.168.1.10/apply"],
    ["localhost", "https://localhost/apply"],
    ["similar but different domain", "https://acme-careers.com/apply"],
    ["password in userinfo", "https://user:pass@acme.com/apply"],
  ];
  for (const [name, url] of bad) {
    it(`rejects ${name}`, () => {
      const r = ok(url);
      expect(r.ok, r.reason).toBe(false);
      expect(r.reason.length).toBeGreaterThan(0);
    });
  }

  it("flags look-alikes with a clear reason", () => {
    expect(ok("https://acme.com.evil.net").reason).toMatch(/look-?alike/i);
    expect(ok("https://greenhouse.io.evil.com/x").reason).toMatch(/look-?alike/i);
  });

  it("rejects a malformed employer domain", () => {
    expect(verifyApplyPage("https://acme.com/x", "https://acme.com/path").ok).toBe(false);
    expect(verifyApplyPage("https://acme.com/x", "").ok).toBe(false);
  });
});

describe("employer domain must be a real, owned domain (review finding 2)", () => {
  for (const d of ["co.uk", "com.au", "github.io", "evil.github.io", "vercel.app", "evil.pages.dev", "greenhouse.io", "lever.co"]) {
    it(`rejects ${d} as an employer domain`, () => {
      expect(isPlausibleEmployerDomain(d).ok, d).toBe(false);
      expect(verifyApplyPage("https://evil.co.uk/apply", d).ok).toBe(false);
    });
  }
  it("still accepts ordinary and country-code employer domains", () => {
    expect(isPlausibleEmployerDomain("acme.com").ok).toBe(true);
    expect(isPlausibleEmployerDomain("acme.co.uk").ok).toBe(true);
    expect(verifyApplyPage("https://careers.acme.co.uk/x", "acme.co.uk").ok).toBe(true);
  });
  it("does not let a page on a shared host pass for a shared-host employer", () => {
    expect(verifyApplyPage("https://evil.github.io/apply", "github.io").ok).toBe(false);
  });
});

describe("ATS pages must belong to the employer's tenant (review finding 4)", () => {
  const acme = "acme.com";
  const good = [
    "https://boards.greenhouse.io/acme/jobs/1",
    "https://job-boards.greenhouse.io/Acme/jobs/1",
    "https://jobs.lever.co/acme/123",
    "https://jobs.ashbyhq.com/acme/456",
    "https://acme.wd5.myworkdayjobs.com/en-US/Careers",
    "https://careers-acme.icims.com/jobs/1",
    "https://apply.workable.com/acme/j/ABC",
  ];
  for (const url of good) {
    it(`accepts ${url}`, () => expect(verifyApplyPage(url, acme).ok, url).toBe(true));
  }
  const bad = [
    "https://boards.greenhouse.io/evilcorp/jobs/1",
    "https://greenhouse.io/x",
    "https://wellfound.com/jobs/1",
    "https://jobs.lever.co/notacme/1",
    "https://evilcorp.wd5.myworkdayjobs.com/en-US/Careers",
  ];
  for (const url of bad) {
    it(`rejects another company's board ${url}`, () => {
      const r = verifyApplyPage(url, acme);
      expect(r.ok, url).toBe(false);
      expect(r.reason).toMatch(/platform|tenant|company/i);
    });
  }
  it("accepts a mismatched tenant only when the owner confirmed the company on the page", () => {
    const url = "https://boards.greenhouse.io/acme-careers-group/jobs/1";
    expect(verifyApplyPage(url, acme).ok).toBe(false);
    const r = verifyApplyPage(url, acme, { ownerConfirmed: true });
    expect(r.ok).toBe(true);
    expect(r.reason).toMatch(/owner/i);
  });
  it("never lets owner confirmation rescue a spoofed or non-ATS host", () => {
    for (const url of ["https://greenhouse.io.evil.com/x", "https://boards.greenhouse.io@evil.com/x", "https://evil.com/apply", "http://boards.greenhouse.io/acme"]) {
      expect(verifyApplyPage(url, acme, { ownerConfirmed: true }).ok, url).toBe(false);
    }
  });
});
