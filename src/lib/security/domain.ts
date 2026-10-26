/**
 * Decides whether a page is safe to fill: https, no userinfo, default port,
 * ASCII-only host, and the host is the employer's domain (or a subdomain) or a
 * known applicant-tracking host. A known ATS host proves only the platform, not
 * the company, because anyone can open a board there; reasons say so.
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

export type DomainCheck = { ok: boolean; reason: string; host?: string };

const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/;

function isOrSubdomainOf(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

export function verifyApplyPage(pageUrl: string, employerDomain: string): DomainCheck {
  const employer = employerDomain.trim().toLowerCase().replace(/\.$/, "");
  if (!DOMAIN_RE.test(employer)) {
    return { ok: false, reason: "Employer domain is missing or malformed (give a bare domain like acme.com)." };
  }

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
    return {
      ok: true,
      reason: `Known applicant-tracking host ${ats}. This confirms the platform, not the company; check the company name on the page.`,
      host,
    };
  }

  const lookalike = [employer, ...KNOWN_ATS_HOSTS].find((d) => host.includes(d));
  if (lookalike) {
    return { ok: false, reason: `Look-alike host: contains ${lookalike} but is not on it.`, host };
  }
  return { ok: false, reason: `Host ${host} is neither ${employer} nor a known applicant-tracking host.`, host };
}
