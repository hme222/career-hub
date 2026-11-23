import { describe, expect, it } from "vitest";
import type { Listing } from "@/lib/discovery/parse";
import { originalLinkFromBoardPage } from "@/lib/discovery/parse";
import { listingToJob, listingsToJobs, tidyLocation } from "./board-jobs";

const base: Listing = {
  title: "Senior Product Designer",
  company: "Acme",
  location: "#remote #US",
  url: "https://jobs.uxjobs.io/jobs/x/",
  source: "UX Jobs board",
  emailDate: "2026-11-20T10:00:00.000Z",
  family: "Digital Product Designer",
  employment: "full-time",
};

describe("board jobs", () => {
  it("tidies board hashtags", () => {
    expect(tidyLocation("#remote #US")).toBe("Remote · US");
    expect(tidyLocation("#NewYorkCity, NY")).toBe("New York City, NY");
    expect(tidyLocation("")).toBeUndefined();
  });

  it("keeps only what the board stated", () => {
    const j = listingToJob(base);
    expect(j).toMatchObject({ workMode: "remote", postedAt: "2026-11-20", categorySlug: "digital-product-design" });
    expect(j.employmentType).toBeUndefined();
    expect(j.pay).toBeUndefined();
    const ny = listingToJob({ ...base, location: "#NewYorkCity, NY" });
    expect(ny.workMode).toBeUndefined();
  });

  it("gives distinct slugs for the same title at one company, and drops repeats", () => {
    const other = listingToJob({ ...base, url: "https://jobs.uxjobs.io/jobs/y/" });
    expect(other.slug).not.toBe(listingToJob(base).slug);
    expect(listingsToJobs([base, base])).toHaveLength(1);
  });

  it("summarizes only from posting text, word for word", () => {
    const text = "About Acme Acme builds things for people everywhere in the world today. About the Role You will design mobile experiences for our consumer app and work closely with engineers. We pay $120,000 - $150,000. Requires 5+ years of product design experience.";
    const j = listingToJob({ ...base, location: "#NewYorkCity, NY" }, text);
    expect(j.summary).toBe("You will design mobile experiences for our consumer app and work closely with engineers. Requires 5+ years of product design experience.");
    expect(j.summary!.split(/(?<=\.) /).every((x) => text.includes(x))).toBe(true);
    expect(j.pay).toBe("$120,000 - $150,000");
    expect(j.experience).toContain("5");
    expect(j.postingRead).toBe(true);
  });

  it("leaves the summary empty when there is no usable text", () => {
    expect(listingToJob(base).summary).toBeUndefined();
    expect(listingToJob(base).postingRead).toBe(false);
    expect(listingToJob(base, "Short.").summary).toBeUndefined();
  });

  it("links only to the original posting, never to a board page", () => {
    expect(listingToJob(base).applyUrl).toBeUndefined();
    expect(listingToJob(base, null, "https://ats.rippling.com/acme/jobs/1").applyUrl).toBe("https://ats.rippling.com/acme/jobs/1");
    expect(listingToJob(base, null, "https://www.linkedin.com/jobs/view/1").applyUrl).toBeUndefined();
    const employer = listingToJob({ ...base, url: "https://jobs.ashbyhq.com/acme/1" });
    expect(employer.applyUrl).toBe("https://jobs.ashbyhq.com/acme/1");
  });

  it("finds the original link on a board role page", () => {
    const html = '<a class="btn apply" href="https://ats.rippling.com/x/jobs/1?a=1&amp;b=2" rel="nofollow">Apply</a><a class="other" href="https://example.com/">x</a>';
    expect(originalLinkFromBoardPage(html)).toBe("https://ats.rippling.com/x/jobs/1?a=1&b=2");
    expect(originalLinkFromBoardPage('<a class="apply" href="https://jobs.uxjobs.io/jobs/x/">a</a>')).toBeNull();
  });
});
