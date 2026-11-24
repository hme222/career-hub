import { describe, expect, it } from "vitest";
import { fetchAll } from "./paging";

/** A fake table that honors .range() and cuts every response at `maxRows`, like PostgREST. */
function fake(total: number, maxRows: number) {
  const calls: [number, number][] = [];
  const page = async (from: number, to: number) => {
    calls.push([from, to]);
    const end = Math.min(to, from + maxRows - 1, total - 1);
    return { data: from >= total ? [] : Array.from({ length: end - from + 1 }, (_, i) => from + i), error: null };
  };
  return { page, calls };
}
const boom = () => new Error("failed");

describe("fetchAll", () => {
  it("returns every row across pages with no overlap or gap", async () => {
    const f = fake(2500, 1000);
    const rows = await fetchAll(f.page, boom);
    expect(rows).toHaveLength(2500);
    expect(rows).toEqual(Array.from({ length: 2500 }, (_, i) => i));
    expect(f.calls[0]).toEqual([0, 999]);
    expect(f.calls[1]).toEqual([1000, 1999]);
  });
  it("handles zero rows and exact multiples of the page size", async () => {
    expect(await fetchAll(fake(0, 1000).page, boom)).toEqual([]);
    expect(await fetchAll(fake(2000, 1000).page, boom)).toHaveLength(2000);
  });
  it("does not skip rows when the server cap is lower than the page size", async () => {
    const rows = await fetchAll(fake(1250, 500).page, boom);
    expect(rows).toEqual(Array.from({ length: 1250 }, (_, i) => i));
  });
  it("throws the mapped error, with no row data, when a page fails", async () => {
    await expect(fetchAll(async () => ({ data: null, error: { code: "XX000" } }), (e) => new Error(`bad ${e.code}`))).rejects.toThrow("bad XX000");
  });
});
