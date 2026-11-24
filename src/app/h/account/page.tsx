import { connection } from "next/server";
import { Suspense } from "react";
import { SectionHeading } from "@/components/section-heading";
import { hostedContext } from "../deps";
import { Loading } from "../ui";
import { signOutAction } from "@/lib/hosted/sign-out";
import { DeleteForm } from "./delete-form";

async function AccountView() {
  await connection(); // request-time page: the session decides what it shows
  const { user } = await hostedContext();
  return (
    <>
      <section aria-labelledby="signed-in-h" className="glass mt-8 rounded-3xl p-6 sm:p-8">
        <h2 id="signed-in-h" className="font-display text-xl font-medium">Signed in</h2>
        <p className="mt-2 text-[var(--muted)]">{user.email}</p>
        <form action={signOutAction} className="mt-4">
          <button type="submit" className="btn btn-ghost">Sign out</button>
        </form>
      </section>

      <section aria-labelledby="export-h" className="glass mt-6 rounded-3xl p-6 sm:p-8">
        <h2 id="export-h" className="font-display text-xl font-medium">Download your data</h2>
        <p className="mt-2 max-w-prose text-[var(--muted)]">A JSON file with your profile, your jobs and your chats.</p>
        <p className="mt-4">
          <a href="/h/account/export" className="btn btn-primary">Download my data</a>
        </p>
      </section>

      <section aria-labelledby="delete-h" className="glass mt-6 rounded-3xl p-6 sm:p-8">
        <h2 id="delete-h" className="font-display text-xl font-medium">Delete your account</h2>
        <p className="mt-2 max-w-prose text-[var(--muted)]">Download your data first if you want a copy. Deleting is permanent.</p>
        <DeleteForm />
      </section>
    </>
  );
}

export default function AccountPage() {
  return (
    <>
      <SectionHeading eyebrow="Private to you" title="Your account" as="h1" />
      <Suspense fallback={<Loading />}>
        <AccountView />
      </Suspense>
    </>
  );
}
