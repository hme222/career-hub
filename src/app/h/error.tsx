"use client"; // Error boundaries must be Client Components.

/**
 * Fallback for any unexpected error inside a friend's hub (/h/*). Plain, neutral copy and a retry button.
 * It never shows or logs the error: in production the message is already generic, and nothing about the
 * failure (message, digest, stack) belongs in front of the friend.
 */
export default function HubError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <section role="alert" className="glass mt-6 rounded-3xl p-6">
      <h1 className="text-lg font-medium">Something went wrong</h1>
      <p className="mt-2 text-sm">Something went wrong on our side. Your data is safe. Try again, or come back later.</p>
      <button type="button" onClick={() => retry()} className="btn btn-primary mt-4">
        Try again
      </button>
    </section>
  );
}
