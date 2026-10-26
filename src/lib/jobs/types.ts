/**
 * Domain types for the job board.
 *
 * These are intentionally close to how the Supabase tables will look
 * (snake_case columns map 1:1 to these camelCase fields), so swapping the
 * mock data for a real query later only touches `src/lib/jobs/index.ts`.
 *
 * NOTE: the exact set of fields on a posting is a placeholder until we
 * decide the real posting details together.
 */

export type EmploymentType = "full-time" | "part-time" | "contract" | "internship";

export type WorkMode = "remote" | "hybrid" | "onsite";

export type JobCategory = {
  slug: string;
  name: string;
  description: string;
};

export type SalaryRange = {
  min: number;
  max: number;
  currency: "USD";
  period: "year" | "hour";
};

export type Job = {
  id: string;
  slug: string;
  title: string;
  /** Employer name (these are roles at other companies). */
  company: string;
  categorySlug: string;
  employmentType: EmploymentType;
  workMode: WorkMode;
  location: string;
  salary?: SalaryRange;
  /** ISO date (YYYY-MM-DD) */
  postedAt: string;
  /** One or two sentences, shown on cards. */
  summary: string;
  /** Longer intro paragraph(s), shown on the detail page. */
  overview: string;
  responsibilities: string[];
  requirements: string[];
  niceToHave?: string[];
  benefits: string[];
  /** Where "Apply" goes: the employer's own posting. */
  applyUrl: string;
  featured: boolean;
};

export type JobFilters = {
  q?: string;
  category?: string;
  type?: EmploymentType;
  mode?: WorkMode;
};

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  "full-time": "Full-time",
  "part-time": "Part-time",
  contract: "Contract",
  internship: "Internship",
};

export const WORK_MODE_LABELS: Record<WorkMode, string> = {
  remote: "Remote",
  hybrid: "Hybrid",
  onsite: "On-site",
};
