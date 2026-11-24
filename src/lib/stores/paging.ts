/**
 * Reads every row of a query by paging with .range(). PostgREST cuts a single response at its
 * max-rows setting (1000 by default) without saying so, so list queries must page. The caller
 * supplies a query with a stable order (always end it with an id tiebreaker) so pages never
 * overlap or skip. The next page starts after the rows actually received, so a server cap
 * lower than `size` cannot make rows go missing; paging ends on an empty page.
 */
export type Page<T> = PromiseLike<{ data: T[] | null; error: { code?: string } | null }>;

export async function fetchAll<T>(page: (from: number, to: number) => Page<T>, fail: (e: { code?: string }) => Error, size = 1000): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const { data, error } = await page(out.length, out.length + size - 1);
    if (error) throw fail(error);
    if (!data || data.length === 0) return out;
    out.push(...data);
  }
}
