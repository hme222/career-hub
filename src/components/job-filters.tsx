import Link from "next/link";
import {
  EMPLOYMENT_TYPE_LABELS,
  WORK_MODE_LABELS,
  type EmploymentType,
  type JobCategory,
  type JobFilters,
  type WorkMode,
} from "@/lib/jobs";

/**
 * A plain GET form: filters live in the URL (shareable, back-button friendly,
 * no client JS needed). The /jobs page reads them from searchParams.
 */
export function JobFilterBar({
  categories,
  values,
  types,
  modes,
  sort,
}: {
  categories: JobCategory[];
  values: JobFilters;
  /** Employment types that at least one listed role states; the filter is hidden when none do. */
  types: EmploymentType[];
  /** Work modes that at least one listed role states. */
  modes: WorkMode[];
  /** Owner-only "Best match" sort. Leave out for visitors: the option is not offered and not read. */
  sort?: { value: "newest" | "best-match" };
}) {
  const hasFilters = Boolean(values.q || values.category || values.type || values.mode || sort?.value === "best-match");

  return (
    <form
      action="/jobs"
      method="get"
      className="glass grid gap-3 rounded-[2rem] p-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]"
    >
      <div>
        <label htmlFor="q" className="sr-only">
          Search roles
        </label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={values.q}
          placeholder="Search roles or locations"
          className="field"
        />
      </div>

      <div>
        <label htmlFor="category" className="sr-only">
          Category
        </label>
        <select id="category" name="category" defaultValue={values.category ?? ""} className="field">
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {types.length > 0 ? (
      <div>
        <label htmlFor="type" className="sr-only">
          Employment type
        </label>
        <select id="type" name="type" defaultValue={values.type ?? ""} className="field">
          <option value="">All types</option>
          {types.map((value) => (
            <option key={value} value={value}>
              {EMPLOYMENT_TYPE_LABELS[value]}
            </option>
          ))}
        </select>
      </div>
      ) : null}

      {modes.length > 0 ? (
      <div>
        <label htmlFor="mode" className="sr-only">
          Work mode
        </label>
        <select id="mode" name="mode" defaultValue={values.mode ?? ""} className="field">
          <option value="">Any work mode</option>
          {modes.map((value) => (
            <option key={value} value={value}>
              {WORK_MODE_LABELS[value]}
            </option>
          ))}
        </select>
      </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-1">
        {sort ? (
          <>
            <label htmlFor="sort" className="sr-only">
              Sort by
            </label>
            <select id="sort" name="sort" defaultValue={sort.value} className="field w-auto">
              <option value="newest">Newest first</option>
              <option value="best-match">Best match</option>
            </select>
          </>
        ) : null}
        <button type="submit" className="btn btn-primary">
          Search
        </button>
        {hasFilters ? (
          <Link href="/jobs" className="text-sm text-muted underline-offset-4 hover:text-foreground hover:underline">
            Clear
          </Link>
        ) : null}
      </div>
    </form>
  );
}
