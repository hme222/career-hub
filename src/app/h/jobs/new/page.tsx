import Link from "next/link";
import { SectionHeading } from "@/components/section-heading";
import { JobForm } from "../job-form";

export default function NewJobPage() {
  return (
    <>
      <p className="text-sm"><Link href="/h/jobs" className="underline underline-offset-4">All jobs</Link></p>
      <div className="mt-4">
        <SectionHeading eyebrow="Private to you" title="Add a job" as="h1" />
      </div>
      <JobForm />
    </>
  );
}
