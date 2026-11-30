/**
 * A cover letter can be requested only when there is something real to write from: posting text on the job,
 * and at least one past role or skill on the profile. Pure, so the page (button state) and the action (refusal
 * before anything is reserved) cannot disagree.
 */

export type CoverLetterEligibility = { eligible: true } | { eligible: false; reason: string };

export function coverLetterEligibility(
  job: { description?: string },
  profile: { experience: unknown[]; skills?: string[] },
): CoverLetterEligibility {
  const hasPosting = Boolean(job.description?.trim());
  const hasBackground = profile.experience.length > 0 || (profile.skills ?? []).some((s) => s.trim());
  if (hasPosting && hasBackground) return { eligible: true };
  if (!hasPosting && !hasBackground) return { eligible: false, reason: "Add the posting text and at least one past role or skill to your profile first." };
  if (!hasPosting) return { eligible: false, reason: "Add the posting text to this job first." };
  return { eligible: false, reason: "Add at least one past role or skill to your profile first." };
}
