/**
 * The longest the dashboard waits for any one card's data. Each Google request
 * has its own shorter limit; this one also covers the Keychain read, chained
 * requests and anything else a loader does, so one stuck card turns into an
 * error note instead of holding the whole page.
 */
export const LOADER_DEADLINE_MS = 25_000;

export class DeadlineExceeded extends Error {
  constructor(ms: number) {
    super(`Took longer than ${Math.round(ms / 1000)} seconds. Reload the page to try again.`);
    this.name = "DeadlineExceeded";
  }
}

/** Settles like `work`, or rejects with DeadlineExceeded after `ms`. The work itself is not stopped. */
export function withDeadline<T>(work: Promise<T>, ms: number = LOADER_DEADLINE_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DeadlineExceeded(ms)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
