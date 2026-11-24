import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { SectionHeading } from "@/components/section-heading";
import { hostedContext } from "../../../deps";
import { Loading } from "../../../ui";
import { JobForm } from "../../job-form";

/** The same form as "Add a job", opened pre-filled. An id that is not the user's own goes back to the list. */
async function EditView({ params }: { params: Promise<{ id: string }> }) {
  await connection(); // request-time page: the session decides what it shows
  const { id: rawId } = await params;
  const { user, stores } = await hostedContext();
  const job = /^\d{1,15}$/.test(rawId) ? await stores.pipeline.get(user.id, Number(rawId)) : undefined;
  if (!job) redirect("/h/jobs");
  return (
    <>
      <p className="text-sm">
        <Link href={`/h/jobs/${job.id}`} className="underline underline-offset-4">Back to this job</Link>
      </p>
      <div className="mt-4">
        <SectionHeading eyebrow="Private to you" title="Edit job" as="h1" />
      </div>
      <JobForm job={job} />
    </>
  );
}

export default function EditJobPage(props: PageProps<"/h/jobs/[id]/edit">) {
  return (
    <Suspense fallback={<Loading />}>
      <EditView params={props.params} />
    </Suspense>
  );
}
