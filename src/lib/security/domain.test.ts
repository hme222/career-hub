import { describe, expect, it } from "vitest";
import { KNOWN_ATS_HOSTS, verifyApplyPage } from "./domain";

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
