import { describe, expect, it } from "vitest";
import { packetsNeedingYou, splitPackets } from "./status";

describe("splitPackets", () => {
  const packets = [{ slug: "a", pipelineId: "50" }, { slug: "b", pipelineId: "51" }, { slug: "c", pipelineId: null }, { slug: "d", pipelineId: "99" }];
  it("moves packets whose job is applied (or later) out of review", () => {
    const r = splitPackets(packets, [{ id: 50, stage: "applied", appliedOn: "2026-11-18" }, { id: 51, stage: "saved" }]);
    expect(r.review.map((p) => p.slug)).toEqual(["b", "c", "d"]);
    expect(r.applied).toEqual([{ slug: "a", pipelineId: "50", appliedOn: "2026-11-18" }]);
  });
  it("keeps closed and interview jobs out of review too", () => {
    const r = splitPackets(packets.slice(0, 2), [{ id: 50, stage: "interview" }, { id: 51, stage: "closed" }]);
    expect(r.review).toEqual([]);
  });
});

describe("packetsNeedingYou", () => {
  it("leaves out Stretch packets, which say to expect silence, and keeps the rest", () => {
    const packets = [{ slug: "a", verdictLabel: "Strong" }, { slug: "b", verdictLabel: "Stretch" }, { slug: "c", verdictLabel: "Review" }, { slug: "d", verdictLabel: "Good" }];
    expect(packetsNeedingYou(packets).map((p) => p.slug)).toEqual(["a", "c", "d"]);
  });
  it("is empty when every packet is a Stretch", () => {
    expect(packetsNeedingYou([{ verdictLabel: "Stretch" }])).toEqual([]);
  });
});
