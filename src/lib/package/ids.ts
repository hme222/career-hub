import "server-only";
import { createHash } from "node:crypto";

/**
 * Stable names for one job's packet and resume. One packet and one resume per job id: the id comes from the ATS
 * link when there is one, else from the posting text, so checking the same job again lands on the same files.
 * Everything built here uses only [a-z0-9-] (slug) or [A-Za-z0-9_.-] (resume file), never raw posting text.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A job id token: letters and digits only, at least one digit, so a word like "engineering" is not taken for an id. */
const TOKEN = /^(?=.*\d)[A-Za-z0-9]{5,20}$/;
const ID_PARAMS = ["gh_jid", "jid", "job_id", "jobId", "jobid", "job"];
const ID_BEFORE = new Set(["j", "job", "jobs", "position", "positions", "posting", "postings", "requisition"]);

/** The ATS job id in a posting link (Workable, Greenhouse, Lever, Ashby and similar), or null. */
export function atsJobId(url: string | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  for (const k of ID_PARAMS) {
    const v = u.searchParams.get(k);
    if (v && TOKEN.test(v)) return v;
  }
  const segs = u.pathname.split("/").filter(Boolean);
  const uuid = segs.find((s) => UUID.test(s));
  if (uuid) return uuid.slice(0, 8);
  for (let i = 0; i < segs.length - 1; i++) {
    if (ID_BEFORE.has(segs[i].toLowerCase()) && TOKEN.test(segs[i + 1])) return segs[i + 1];
  }
  return null;
}

/** The ATS id, else the first 8 hex of sha256 of the posting text. Always letters and digits only. */
export function jobIdFor(url: string | undefined, text: string): string {
  // A form round trip turns line feeds into CRLF, so line endings are normalized before hashing.
  return atsJobId(url) ?? createHash("sha256").update(text.replace(/\r\n?/g, "\n")).digest("hex").slice(0, 8);
}

function slug(s: string, max: number): string {
  return s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

/** lowercase company-title-<job id>; only [a-z0-9-], at most 77 characters. */
export function packetSlug(company: string, title: string, jobId: string): string {
  const parts = [slug(company, 25), slug(title, 30)].filter(Boolean);
  if (!parts.length) parts.push("job");
  return `${parts.join("-")}-${jobId.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
}

const seg = (s: string, max: number) => s.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, max).replace(/_+$/, "");

/** Hillary_Esposito_<Company>_<Title>_<job id>_Resume.docx, only [A-Za-z0-9_.-]. */
export function resumeFileName(first: string, last: string, company: string, title: string, jobId: string): string {
  const parts = [seg(first, 20), seg(last, 20), seg(company, 30), seg(title, 40)].filter(Boolean);
  return `${parts.join("_")}_${jobId.replace(/[^A-Za-z0-9]/g, "")}_Resume.docx`;
}

/** The short tag in this application's portfolio link (/r/<ref>): lowercase, digits and hyphens, up to 30 characters. */
export function refFor(company: string): string {
  return slug(company, 30) || "job";
}

/** The first word of the company's slug (Bask Health gives "bask"): what a packet or roles file for the same company starts with. Empty when the company is unknown. */
export function companyKey(company: string): string {
  return slug(company, 30).split("-")[0] ?? "";
}
