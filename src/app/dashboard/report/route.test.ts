import { beforeEach, describe, expect, it, vi } from "vitest";

const signedIn = vi.fn();
const list = vi.fn();
vi.mock("@/lib/dashboard/session", () => ({ isOwnerSignedIn: () => signedIn() }));
vi.mock("@/lib/jobs/pipeline", () => ({ openPipeline: () => ({ list, close: vi.fn() }) }));

import { GET } from "./route";

beforeEach(() => {
  signedIn.mockReset();
  list.mockReset();
});

describe("GET /dashboard/report", () => {
  it("answers 404 to anyone who is not the owner, and never reads the pipeline", async () => {
    signedIn.mockResolvedValue(false);
    const res = await GET();
    expect(res.status).toBe(404);
    expect(list).not.toHaveBeenCalled();
  });

  it("gives the owner a Markdown attachment that is not cached", async () => {
    signedIn.mockResolvedValue(true);
    list.mockReturnValue([]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/markdown");
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="job-search-report-\d{4}-\d{2}-\d{2}\.md"$/);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.text()).toContain("No applications are recorded yet.");
  });
});
