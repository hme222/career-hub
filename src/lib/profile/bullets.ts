/**
 * Results check for resume bullets. Advice only. A recruiter searching or
 * skimming needs a result, not a duty list. Rules come from
 * src/content/recruiter-checklist.md. Never invents a number: it only flags
 * and hands back the formula for the owner to fill from facts she can source.
 */

export type BulletFlag = "duty-opener" | "no-result" | "too-long";
export type BulletFinding = { index: number; start: string; flags: BulletFlag[]; message: string };

export const BULLET_FORMULA = "Accomplished [X] as measured by [Y] by doing [Z]";

const MAX_BULLETS = 200;
const MAX_WORDS = 40;

const DUTY_OPENER =
  /^(responsible for|duties (included|include)|in charge of|tasked with|helped( to)?|assisted( with| in)?|worked on|participated in|involved in|handled|supported)\b/i;

// A number, percent, currency, or a count word counts as something searchable and checkable.
const HAS_NUMBER = /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|dozens?|hundreds?|thousands?)\b/i;
// Outcome language: acceptable proof when no honest number exists.
const OUTCOME =
  /\b(cut|cutting|reduc\w*|increas\w*|improv\w*|saved|raised|grew|launched|shipped|certified|earned|won|replaced|eliminat\w*|prevent\w*|built|delivered|narrowed|adopted)\b/i;

const MESSAGES: Record<BulletFlag, string> = {
  "duty-opener": "Opens with a duty phrase. Lead with what you accomplished.",
  "no-result": "No number or outcome. Say what changed and how you know; if no honest number exists, name the observable result instead of inventing one.",
  "too-long": `Over ${MAX_WORDS} words. A recruiter skims this in seconds; split it or cut to the result.`,
};

export function reviewBullets(bullets: string[]): BulletFinding[] {
  const out: BulletFinding[] = [];
  bullets.slice(0, MAX_BULLETS).forEach((raw, index) => {
    const text = raw.replace(/^[\s•\-*–]+/, "").trim();
    if (!text) return;
    const flags: BulletFlag[] = [];
    if (DUTY_OPENER.test(text)) flags.push("duty-opener");
    if (!HAS_NUMBER.test(text) && !OUTCOME.test(text)) flags.push("no-result");
    if (text.split(/\s+/).length > MAX_WORDS) flags.push("too-long");
    if (!flags.length) return;
    out.push({
      index,
      start: text.slice(0, 60),
      flags,
      message: `${flags.map((f) => MESSAGES[f]).join(" ")} Rewrite as: ${BULLET_FORMULA}. Use only numbers you can source.`,
    });
  });
  return out;
}
