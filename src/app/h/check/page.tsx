import { SectionHeading } from "@/components/section-heading";
import { CheckForm } from "./check-form";

/** The form posts to a Server Action that checks the signed-in user's own profile; the page itself reads nothing. */
export default function CheckPage() {
  return (
    <>
      <SectionHeading eyebrow="Private to you" title="Fit check" as="h1" />
      <p className="mt-4 max-w-prose text-[var(--muted)]">Paste a posting to see how it lines up with the skills and job titles in your profile, and whether the listing looks real. Nothing is saved or sent.</p>
      <CheckForm />
    </>
  );
}
