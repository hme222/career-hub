import Link from "next/link";
import {
  EMPLOYMENT_TYPE_LABELS,
  WORK_MODE_LABELS,
  type JobCategory,
  type JobFilters,
} from "@/lib/jobs";

/**
 * A plain GET form: filters live in the URL (shareable, back-button friendly,
 * no client JS needed). The /jobs page reads them from searchParams.
 */
export function JobFilterBar({
  categories,
  values,
}: {
  categories: JobCategory[];
  values: JobFilters;
}) {
  const hasFilters = Boolean(values.q || values.category || values.type || values.mode);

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

      <div>
        <label htmlFor="type" className="sr-only">
          Employment type
        </label>
        <select id="type" name="type" defaultValue={values.type ?? ""} className="field">
          <option value="">All types</option>
          {Object.entries(EMPLOYMENT_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="mode" className="sr-only">
          Work mode
        </label>
        <select id="mode" name="mode" defaultValue={values.mode ?? ""} className="field">
          <option value="">Any work mode</option>
          {Object.entries(WORK_MODE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-1">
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
