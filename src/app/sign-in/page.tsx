"use client";

import { useActionState } from "react";
import { requestSignInLink, type SignInState } from "./actions";

const initial: SignInState = { status: "idle", message: "" };

export default function SignInPage() {
  const [state, formAction, pending] = useActionState(requestSignInLink, initial);

  return (
    <main className="mx-auto w-full max-w-md px-4 py-24 sm:px-6">
      <h1 className="font-display text-3xl font-medium tracking-tight">Sign in</h1>
      <p className="mt-3 text-muted">
        This hub is invite-only. Enter your email and we will send you a sign-in link.
      </p>
      <form action={formAction} className="mt-8 flex flex-col gap-3" noValidate>
        <label htmlFor="email" className="text-sm font-medium">
          Email address
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          aria-describedby="sign-in-status"
          className="rounded-md border border-current/30 bg-transparent px-3 py-2"
        />
        <button type="submit" disabled={pending} className="btn btn-primary mt-2">
          {pending ? "Sending..." : "Email me a sign-in link"}
        </button>
      </form>
      <p
        id="sign-in-status"
        role={state.status === "error" ? "alert" : "status"}
        className="mt-4 text-sm"
      >
        {state.message}
      </p>
    </main>
  );
}
