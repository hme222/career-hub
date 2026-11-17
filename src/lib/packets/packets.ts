import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { parseBlocks, type Block } from "@/lib/text/blocks";

export { parseBlocks, type Block };

/**
 * Application packets: one markdown file per job in application-docs/packets
 * (verdict, requirement scorecard, pushback, cover letter, checklist), plus the
 * resume .docx built into Downloads. This module only reads them so the owner
 * can review before applying. It never sends or submits anything.
 */

const DIR = path.join(process.cwd(), "application-docs", "packets");
const DOWNLOADS = path.join(os.homedir(), "Downloads");

export type Section = { title: string; blocks: Block[]; raw: string };

export type Packet = {
  slug: string;
  title: string;
  resume: string | null;
  posting: string | null;
  portfolioLink: string | null;
  pipelineId: string | null;
  verdictLabel: "Strong" | "Good" | "Stretch" | "Review";
  verdictLine: string;
  sections: Section[];
  coverLetter: string | null;
};

export function parsePacket(slug: string, md: string): Packet {
  const lines = md.split("\n");
  const title = (lines.find((l) => l.startsWith("# ")) ?? `# ${slug}`).slice(2).trim();
  const meta = (key: string) => lines.find((l) => l.toLowerCase().startsWith(`${key}:`))?.slice(key.length + 1).trim() ?? null;
  const parts = md.split(/^## /m).slice(1);
  const sections: Section[] = parts.map((p) => {
    const nl = p.indexOf("\n");
    const raw = p.slice(nl + 1).trim();
    return { title: p.slice(0, nl).trim(), blocks: parseBlocks(raw), raw };
  });
  const verdict = sections.find((s) => s.title === "Verdict");
  const first = verdict?.raw.split("\n").find((l) => l.trim()) ?? "";
  const bold = first.match(/^\*\*(.+?)\*\*/)?.[1] ?? "";
  const verdictLabel: Packet["verdictLabel"] = /^strong/i.test(bold) ? "Strong" : /^good/i.test(bold) ? "Good" : /^stretch/i.test(bold) ? "Stretch" : "Review";
  const letter = sections.find((s) => s.title.toLowerCase().startsWith("cover letter"));
  return {
    slug,
    title,
    resume: meta("resume"),
    posting: meta("posting"),
    portfolioLink: meta("portfolio link for this application"),
    pipelineId: meta("pipeline id"),
    verdictLabel,
    verdictLine: first.replace(/\*\*/g, ""),
    sections,
    coverLetter: letter?.raw ?? null,
  };
}

export async function listPackets(): Promise<Packet[]> {
  let names: string[];
  try {
    names = (await readdir(DIR)).filter((n) => n.endsWith(".md")).toSorted();
  } catch {
    return [];
  }
  const packets = await Promise.all(names.map(async (n) => parsePacket(n.replace(/\.md$/, ""), await readFile(path.join(DIR, n), "utf8"))));
  const rank = { Strong: 0, Good: 1, Review: 2, Stretch: 3 } as const;
  return packets.toSorted((a, b) => rank[a.verdictLabel] - rank[b.verdictLabel]);
}

/** Plain text of a resume .docx in Downloads, one line per paragraph. Null if the file is not there. */
export async function resumeText(file: string | null): Promise<string[] | null> {
  if (!file || !/^[\w.-]+\.docx$/.test(file)) return null;
  try {
    const { stdout } = await promisify(execFile)("unzip", ["-p", path.join(DOWNLOADS, file), "word/document.xml"], { maxBuffer: 16 * 1024 * 1024 });
    return docxParagraphs(stdout);
  } catch {
    return null;
  }
}

export function docxParagraphs(xml: string): string[] {
  const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  return xml
    .split(/<\/w:p>/)
    .map((p) => decode(p.replace(/<w:tab\/>/g, "  ").replace(/<[^>]+>/g, "")).trim())
    .filter(Boolean);
}
