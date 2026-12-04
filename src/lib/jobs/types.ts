/**
 * Domain types for the "Open roles" board.
 *
 * Roles come from the UX Jobs board (see `src/lib/discovery/board.ts`). The
 * board gives a title, employer, link, location and posted date. Anything it
 * does not state (employment type, work mode other than remote, pay) is left
 * undefined and shown as "not listed" - never guessed.
 */

export type EmploymentType = "full-time" | "part-time" | "contract" | "internship";

export type WorkMode = "remote" | "hybrid" | "onsite";

export type JobCategory = {
  slug: string;
  name: string;
  description: string;
};

export type Job = {
  id: string;
  slug: string;
  title: string;
  /** Employer name (these are roles at other companies). */
  company: string;
  categorySlug: string;
  /** Not given by the board, so currently never set. */
  employmentType?: EmploymentType;
  /** Set to "remote" only when the board says remote. */
  workMode?: WorkMode;
  /** Location as the board states it, tidied for display; absent when not given. */
  location?: string;
  /** Pay as the board or the posting text states it; absent when neither does. */
  pay?: string;
  /** One or two sentences copied from the posting; absent when its text is unavailable or has none. */
  summary?: string;
  /** Years of experience the posting mentions. */
  experience?: string;
  /** True when the posting text could be read (so "not stated" means the posting does not say). */
  postingRead: boolean;
  /** ISO date (YYYY-MM-DD) the board published the role. */
  postedAt: string;
  /** The employer's or ATS's original posting page. Absent when it could not be found; a job-board page is never used. */
  applyUrl?: string;
  /** Where the role was read from, for the credit line. */
  source: string;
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

/** Pipeline tracking (private, stored in .data/jobs.sqlite). Separate from the public `Job` board. */
export type PipelineStage =
  | "saved"
  | "fit-checked"
  | "applied"
  | "replied"
  | "interview"
  | "offer"
  | "closed";

export const PIPELINE_STAGES: PipelineStage[] = [
  "saved", "fit-checked", "applied", "replied", "interview", "offer", "closed",
];

export type PipelineRecord = {
  id: number;
  title: string;
  company: string;
  /** Verified employer domain, e.g. acme.com; used by the apply-page check. */
  employerDomain: string;
  postingUrl: string;
  description?: string;
  source: "manual" | "email" | "alert" | "site";
  stage: PipelineStage;
  contactName?: string;
  contactRelationship?: string;
  referralStatus?: "none" | "asked" | "referred";
  /** ISO date YYYY-MM-DD */
  appliedOn?: string;
  /** ISO date YYYY-MM-DD */
  nextFollowUp?: string;
  /** ISO date YYYY-MM-DD the employer or board published the posting. Absent when not known; never guessed from the date it was saved. */
  postedOn?: string;
  /** ISO date YYYY-MM-DD a person first wrote back. A stored fact: it stays when the job is later closed. */
  repliedOn?: string;
  notes?: string;
  /** Deterministic company+title key used to spot the same posting arriving twice. */
  jobKey: string;
  createdAt: string;
  /** Last change; drives the stale-application sweep. */
  updatedAt: string;
};
