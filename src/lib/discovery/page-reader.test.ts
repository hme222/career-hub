import { describe, expect, it } from "vitest";
import { isPublicIp, jobPostingFromHtml, postingFromHtml } from "./page-reader";

describe("isPublicIp", () => {
  it("blocks loopback, private, link-local and other non-public addresses", () => {
    for (const ip of ["127.0.0.1", "10.0.0.5", "172.16.4.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) {
      expect(isPublicIp(ip), ip).toBe(false);
    }
  });
  it("allows ordinary public addresses", () => {
    for (const ip of ["8.8.8.8", "151.101.1.69", "172.15.0.1", "2606:4700:4700::1111"]) expect(isPublicIp(ip), ip).toBe(true);
  });
  it("rejects things that are not addresses", () => {
    expect(isPublicIp("localhost")).toBe(false);
  });
});

const LONG = "We are hiring a designer. Responsibilities include research, prototyping and testing with users across the product. ".repeat(12);

describe("postingFromHtml", () => {
  it("prefers the schema.org JobPosting description", () => {
    const html = `<html><script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "JobPosting", description: `<p>${LONG}</p>` })}</script><body>shell</body></html>`;
    expect(jobPostingFromHtml(html)?.text).toMatch(/Responsibilities include research/);
    expect(postingFromHtml(html)?.text).toMatch(/prototyping/);
  });
  it("carries the title and employer from the JobPosting", () => {
    const html = `<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", title: "UX Researcher", hiringOrganization: { name: "Acme" }, description: LONG })}</script>`;
    expect(jobPostingFromHtml(html)).toMatchObject({ title: "UX Researcher", company: "Acme" });
  });
  it("reads a JobPosting nested in @graph", () => {
    const html = `<script type="application/ld+json">${JSON.stringify({ "@graph": [{ "@type": "WebSite" }, { "@type": "JobPosting", description: LONG }] })}</script>`;
    expect(jobPostingFromHtml(html)?.text).toMatch(/hiring a designer/);
  });
  it("accepts a long page that reads like a posting", () => {
    expect(postingFromHtml(`<body><main><h1>Designer</h1><p>${LONG}</p><p>Qualifications: Figma.</p></main></body>`)?.text).toMatch(/Qualifications/);
  });
  it("rejects a JavaScript shell or login wall", () => {
    expect(postingFromHtml("<html><body><div id='root'></div><script src='app.js'></script></body></html>")).toBeNull();
    expect(postingFromHtml(`<body><p>${"Sign in to continue. ".repeat(80)}</p></body>`)).toBeNull();
  });
});
