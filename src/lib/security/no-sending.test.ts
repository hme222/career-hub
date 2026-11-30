import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Nothing in the hosted app sends anything: drafts (follow-ups, cover letters) are drafted only, and the only
 * outbound call is the Anthropic SDK inside src/lib/ai/friend-model.ts. One repo-wide check over all hosted and
 * AI code (src/app/h, src/lib/hosted, src/lib/ai; test files excluded, since they name these words to forbid them).
 *
 * Imports are checked by module specifier (so "resend" the package fails, "resends" in a comment does not), and
 * code is checked with comments removed for direct network calls.
 */

const SRC = path.resolve(__dirname, "../..");
const ROOT = path.resolve(SRC, "..");
const rel = (f: string) => path.relative(ROOT, f);
// sign-in and auth: the sign-in link goes out through the Supabase SDK (signInWithOtp), which is allowed.
const DIRS = ["app/h", "app/sign-in", "app/auth", "lib/hosted", "lib/ai"].map((d) => path.join(SRC, d));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
}

/** Email, SMS and HTTP client packages, matched against bare (package) specifiers. */
const SENDING_PACKAGE =
  /^(?:(?:nodemailer|sendgrid|resend|twilio|axios|googleapis|node-fetch|undici|got|ky|superagent|postmark|mailgun|emailjs)(?:\/|$)|@(?:sendgrid|googleapis|mailchimp|emailjs)\/)|^(?:node:)?(?:net|tls|http|https|http2|dgram)$/;
/** Any specifier, local or package, naming mail transport or a Gmail client. */
const SENDING_ANY_SPEC = /smtp|gmail/i;
/** Direct network calls and sending clients in code (comments removed). */
const SENDING_CODE: [string, RegExp][] = [
  ["fetch(", /(?<![\w.])fetch\s*\(/],
  ["globalThis.fetch / window.fetch", /\b(globalThis|window|self)\.fetch\b/],
  ["XMLHttpRequest", /\bXMLHttpRequest\b/],
  ["sendBeacon", /\bsendBeacon\b/],
  ["WebSocket", /\bnew\s+WebSocket\b/],
  ["axios", /\baxios\b/],
  ["nodemailer", /\bnodemailer\b/i],
  ["sendgrid", /\bsendgrid\b/i],
  ["twilio", /\btwilio\b/i],
  ["smtp", /\bsmtp\b/i],
];

function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
}

/** Runtime specifiers only: type-only imports pull in no code. */
function runtimeSpecifiers(code: string): string[] {
  const stripped = code
    .replace(/^\s*(import|export)\s+type\b[^;]*;?/gm, "")
    .replace(/^\s*import\s*\{\s*(?:type\s+\w+(?:\s+as\s+\w+)?\s*,?\s*)+\}\s*from\s*["'][^"']+["'];?/gm, "");
  return [...stripped.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']|require\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1] ?? m[2]);
}

function findings(file: string): string[] {
  const code = readFileSync(file, "utf8");
  const out: string[] = [];
  for (const spec of runtimeSpecifiers(code)) {
    const bare = !spec.startsWith(".") && !spec.startsWith("@/");
    if ((bare && SENDING_PACKAGE.test(spec)) || SENDING_ANY_SPEC.test(spec)) out.push(`${rel(file)} imports ${spec}`);
  }
  const body = stripComments(code);
  for (const [name, re] of SENDING_CODE) if (re.test(body)) out.push(`${rel(file)} uses ${name}`);
  return out;
}

const files = DIRS.flatMap(walk);

describe("hosted and AI code never sends anything", () => {
  it("covers the hosted pages, hosted lib and AI lib", () => {
    const names = files.map(rel);
    for (const f of ["src/app/h/jobs/draft-actions.ts", "src/app/h/jobs/cover-letter-actions.ts", "src/lib/hosted/drafts.ts", "src/lib/ai/friend-model.ts", "src/lib/ai/draft-follow-up.ts", "src/app/sign-in/actions.ts", "src/app/auth/callback/route.ts"]) {
      expect(names).toContain(f);
    }
  });

  it("the checks catch what they are meant to, and pass prose and type-only imports", () => {
    const hits = (code: string) => {
      const specs = runtimeSpecifiers(code);
      const body = stripComments(code);
      return [
        ...specs.filter((s) => (!s.startsWith(".") && !s.startsWith("@/") && SENDING_PACKAGE.test(s)) || SENDING_ANY_SPEC.test(s)),
        ...SENDING_CODE.filter(([, re]) => re.test(body)).map(([n]) => n),
      ];
    };
    expect(hits(`import { Resend } from "resend";`)).toEqual(["resend"]);
    expect(hits(`import nodemailer from "nodemailer";`)).toContain("nodemailer");
    expect(hits(`import sg from "@sendgrid/mail";`)).toContain("@sendgrid/mail");
    expect(hits(`import https from "node:https";`)).toEqual(["node:https"]);
    expect(hits(`const t = require("twilio");`)).toContain("twilio");
    expect(hits(`import { google } from "googleapis";`)).toEqual(["googleapis"]);
    expect(hits(`import { listMail } from "@/lib/dashboard/gmail";`)).toEqual(["@/lib/dashboard/gmail"]);
    expect(hits(`const r = await fetch("https://example.test");`)).toEqual(["fetch("]);
    expect(hits(`import axios from "axios"; axios.post("x");`)).toEqual(["axios", "axios"]);
    // Not findings: prose, a type-only import, a method merely named like fetch.
    expect(hits(`// The form always resends the stage`)).toEqual([]);
    expect(hits(`import type { MailItem } from "@/lib/dashboard/gmail";`)).toEqual([]);
    expect(hits(`const rows = await store.prefetch(1); const url = "https://x.test"; // fetch( in prose`)).toEqual([]);
  });

  it("no hosted or AI file imports a mail, SMS or HTTP client or makes a direct network call", () => {
    expect(files.flatMap(findings)).toEqual([]);
  });

  it("the Anthropic SDK is the only outbound client, imported at runtime by friend-model.ts and not by hosted pages or hosted lib", () => {
    const sdk = files.filter((f) => runtimeSpecifiers(readFileSync(f, "utf8")).some((s) => /^@anthropic-ai\/sdk(\/|$)/.test(s))).map(rel);
    expect(sdk).toContain("src/lib/ai/friend-model.ts");
    expect(sdk.filter((f) => f.startsWith("src/app/h/") || f.startsWith("src/lib/hosted/"))).toEqual([]);
  });
});
