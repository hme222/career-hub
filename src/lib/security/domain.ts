/**
 * Decides whether a page is safe to fill: https, no userinfo, default port,
 * ASCII-only host, and either the employer's own domain (or a subdomain) or a
 * known applicant-tracking host whose tenant (company board) matches the
 * employer. Anyone can open a board on an ATS, so an ATS host alone proves
 * only the platform; the owner can confirm the company on the page herself.
 */

export const KNOWN_ATS_HOSTS = [
  "greenhouse.io",
  "lever.co",
  "myworkdayjobs.com",
  "ashbyhq.com",
  "smartrecruiters.com",
  "icims.com",
  "workable.com",
  "wellfound.com",
];

/** Registry suffixes: any name under them is a separate organisation, but the suffix itself is not an employer. */
const PUBLIC_SUFFIXES = [
  "co.uk", "org.uk", "ac.uk", "gov.uk", "com.au", "net.au", "org.au", "co.nz", "co.jp",
  "co.in", "com.br", "com.cn", "co.za", "com.mx", "com.sg", "co.kr",
];

/** Shared hosting: every subdomain belongs to a different, unrelated owner, so neither the suffix nor anything under it identifies an employer. */
const SHARED_HOSTS = [
  "github.io", "gitlab.io", "pages.dev", "workers.dev", "vercel.app", "netlify.app", "web.app",
  "firebaseapp.com", "herokuapp.com", "azurewebsites.net", "cloudfront.net", "amazonaws.com",
  "blogspot.com", "wordpress.com", "wixsite.com", "squarespace.com", "myshopify.com", "notion.site",
  "carrd.co", "webflow.io", "onrender.com", "fly.dev", "repl.co",
];

export type DomainCheck = { ok: boolean; reason: string; host?: string };
export type VerifyOptions = { ownerConfirmed?: boolean };

const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/;

function isOrSubdomainOf(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** The employer domain is the trust anchor, so it must be a real, owned, non-platform domain. */
export function isPlausibleEmployerDomain(domain: string): { ok: boolean; reason: string } {
  const d = domain.trim().toLowerCase().replace(/\.$/, "");
  if (!DOMAIN_RE.test(d)) return { ok: false, reason: "Employer domain is missing or malformed (give a bare domain like acme.com)." };
  if (PUBLIC_SUFFIXES.includes(d)) return { ok: false, reason: `${d} is a public suffix, not an employer's domain.` };
  if (SHARED_HOSTS.some((s) => isOrSubdomainOf(d, s))) return { ok: false, reason: `${d} is on a shared hosting platform, so it does not identify one employer.` };
  if (KNOWN_ATS_HOSTS.some((a) => isOrSubdomainOf(d, a))) return { ok: false, reason: `${d} is a hiring platform, not an employer. Use the company's own domain.` };
  return { ok: true, reason: "ok" };
}

const GENERIC_LABELS = new Set(["www", "boards", "job-boards", "jobs", "job", "careers", "career", "apply", "eu", "en-us", "hire", "talent"]);

const squash = (s: string) =>
  s.toLowerCase().replace(/^(careers|jobs)[-_]/, "").replace(/[-_](careers|jobs|inc|llc|ltd)$/, "").replace(/[^a-z0-9]/g, "");

/** Company identifiers an ATS page exposes: leftover host labels and the first two path segments. */
function tenantCandidates(url: URL, atsDomain: string): string[] {
  const hostLabels = url.hostname.toLowerCase().replace(/\.$/, "").slice(0, -atsDomain.length - 1).split(".").filter(Boolean);
  const pathSegs = url.pathname.split("/").filter(Boolean).slice(0, 2);
  return [...hostLabels.filter((l) => !GENERIC_LABELS.has(l) && !/^wd\d+$/.test(l)), ...pathSegs].map(squash).filter(Boolean);
}

function employerLabel(employer: string): string {
  const labels = employer.split(".");
  const last2 = labels.slice(-2).join(".");
  const take = PUBLIC_SUFFIXES.includes(last2) ? -3 : -2;
  return squash(labels.slice(take)[0] ?? "");
}

export function verifyApplyPage(pageUrl: string, employerDomain: string, opts: VerifyOptions = {}): DomainCheck {
  const employerCheck = isPlausibleEmployerDomain(employerDomain);
  if (!employerCheck.ok) return { ok: false, reason: employerCheck.reason };
  const employer = employerDomain.trim().toLowerCase().replace(/\.$/, "");

  let url: URL;
  try {
    url = new URL(pageUrl);
  } catch {
    return { ok: false, reason: "Page address is not a valid URL." };
  }
  if (url.protocol !== "https:") return { ok: false, reason: "Page is not https." };
  if (url.username || url.password) {
    return { ok: false, reason: "Address contains a user name or password section, a common phishing trick." };
  }
  if (url.port) return { ok: false, reason: "Address uses a non-standard port." };

  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (/[^\x00-\x7f]/.test(host) || host.split(".").some((l) => l.startsWith("xn--"))) {
    return { ok: false, reason: "Host uses international or look-alike characters.", host };
  }

  if (isOrSubdomainOf(host, employer)) {
    return { ok: true, reason: `Host matches the employer domain ${employer}.`, host };
  }

  const ats = KNOWN_ATS_HOSTS.find((a) => isOrSubdomainOf(host, a));
  if (ats) {
    const label = employerLabel(employer);
    if (label && tenantCandidates(url, ats).includes(label)) {
      return { ok: true, reason: `Known applicant-tracking host ${ats}, and the company board matches ${employer}.`, host };
    }
    if (opts.ownerConfirmed) {
      return { ok: true, reason: `Known applicant-tracking host ${ats}; the owner confirmed the company on the page.`, host };
    }
    return {
      ok: false,
      reason: `Platform host ${ats}, but the company board does not match ${employer}. Anyone can open a board on this platform; check the company name on the page and confirm it with the owner.`,
      host,
    };
  }

  const lookalike = [employer, ...KNOWN_ATS_HOSTS].find((d) => host.includes(d));
  if (lookalike) {
    return { ok: false, reason: `Look-alike host: contains ${lookalike} but is not on it.`, host };
  }
  return { ok: false, reason: `Host ${host} is neither ${employer} nor a known applicant-tracking host.`, host };
}
