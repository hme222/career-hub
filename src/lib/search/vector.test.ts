import { describe, expect, it } from "vitest";
import { asksAboutApplications, buildIndex, search, searchPrompt, tokens, type Doc } from "./vector";

const doc = (id: string, title: string, text: string, kind: Doc["kind"] = "job"): Doc => ({ id, kind, title, text, private: kind !== "job" });

describe("tokens", () => {
  it("drops filler, stems, and adds two-word phrases", () => {
    const t = tokens("The researchers are running usability studies");
    expect(t).toContain("researcher");
    expect(t).toContain("usability");
    expect(t).toContain("study");
    expect(t).toContain("usability study");
    expect(t).not.toContain("the");
  });
});

describe("search", () => {
  const docs = [
    doc("a", "Junior UX Researcher", "Bask Health runs usability testing with clinicians and patients. Remote United States."),
    doc("b", "Backend Engineer", "Build payment services in Go. Kubernetes, Postgres, on-call."),
    doc("c", "Product Designer", "Design checkout flows for a fintech app. Figma, prototyping, user research."),
    doc("d", "Pratt Institute: MS Information Experience Design", "Fee waiver requested. Deadline January 5.", "program"),
  ];
  const index = buildIndex(docs);
  it("ranks the best match first and says which words matched", () => {
    const hits = search(index, "usability research with patients");
    expect(hits[0].doc.id).toBe("a");
    expect(hits[0].terms).toContain("usability");
  });
  it("finds a related word the posting does not use literally", () => {
    const hits = search(index, "healthcare");
    expect(hits.map((h) => h.doc.id)).toContain("a");
  });
  it("returns nothing for words that appear nowhere", () => {
    expect(search(index, "kubernetes helicopter pilot").map((h) => h.doc.id)).toEqual(["b"]);
    expect(search(index, "zzzz qqqq")).toEqual([]);
  });
  it("can be limited to one kind of document", () => {
    expect(search(index, "deadline fee waiver", { kinds: ["job"] })).toEqual([]);
    expect(search(index, "deadline fee waiver", { kinds: ["program"] })[0].doc.id).toBe("d");
  });
});

describe("searchPrompt", () => {
  it("reads search prompts and ignores ordinary questions", () => {
    expect(searchPrompt("search: remote healthcare research")).toBe("remote healthcare research");
    expect(searchPrompt("Find jobs about telehealth")).toBe("jobs about telehealth");
    expect(searchPrompt("/search pratt deadline")).toBe("pratt deadline");
    expect(searchPrompt("Where do my applications stand?")).toBeNull();
    expect(searchPrompt("find")).toBeNull();
  });
});

describe("applied jobs stay hidden unless asked for", () => {
  const docs: Doc[] = [
    { id: "a", kind: "pipeline", title: "Junior UX Researcher", sub: "Bask Health, applied", text: "usability research", private: true, sent: true },
    { id: "b", kind: "job", title: "UX Researcher", sub: "Acme", text: "usability research with patients", private: false },
  ];
  const index = buildIndex(docs);
  it("skips sent documents when asked to", () => {
    expect(search(index, "ux research", { skip: (d) => Boolean(d.sent) }).map((h) => h.doc.id)).toEqual(["b"]);
    expect(search(index, "ux research").map((h) => h.doc.id).sort()).toEqual(["a", "b"]);
  });
  it("includes them when the search is about applications", () => {
    expect(asksAboutApplications("jobs I applied to at bask")).toBe(true);
    expect(asksAboutApplications("which ones rejected me")).toBe(true);
    expect(asksAboutApplications("remote healthcare research")).toBe(false);
  });
});
