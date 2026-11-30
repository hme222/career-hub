import { fitCheck } from "@/lib/fit/check";
import type { PipelineRecord } from "@/lib/jobs/types";
import type { Profile } from "@/lib/profile/schema";

/**
 * Resume tailoring suggestions for one saved role, as a thin mapping over fitCheck. Pure and
 * deterministic: no network, no AI call, no storage. `yours` is always a skill or job title exactly
 * as the friend wrote it in their profile; nothing is invented. A requirement the profile does not
 * support is listed only as a gap, never as wording to add.
 */

export type TailoringPair = { posting: string; yours: string };
export type Tailoring = { addWording: TailoringPair[]; gaps: string[]; notes: string[] };

const NO_TEXT_NOTE = "The posting text is missing, so there is nothing to tailor to. Add it to the job.";
const NOTHING_NOTE = "Nothing in this posting matched your profile under different wording, and no listed skills are missing.";

export function suggestTailoring(profile: Profile, record: PipelineRecord): Tailoring {
  const description = record.description ?? "";
  if (!description.trim()) return { addWording: [], gaps: [], notes: [NO_TEXT_NOTE] };

  const fit = fitCheck({ title: record.title, company: record.company, description }, profile);
  // fitCheck compares lowercased terms; map each back to the friend's own text (first match in profile order).
  const original = new Map<string, string>();
  for (const term of [...(profile.skills ?? []), ...profile.experience.map((e) => e.title)]) {
    const key = term.toLowerCase();
    if (!original.has(key)) original.set(key, term);
  }

  const addWording: TailoringPair[] = [];
  for (const r of fit.rewordings) {
    for (const lower of r.profile) {
      const yours = original.get(lower);
      if (yours) addWording.push({ posting: r.posting, yours });
    }
  }
  const gaps = [...fit.gaps];
  return { addWording, gaps, notes: addWording.length || gaps.length ? [] : [NOTHING_NOTE] };
}
