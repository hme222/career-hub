import Link from "next/link";
import { Sparkle, SparkleField } from "@/components/sparkle";

export default function NotFound() {
  return (
    <div className="relative mx-auto w-full max-w-6xl px-4 py-24 sm:px-6">
      <SparkleField />
      <p className="eyebrow flex items-center gap-2">
        <Sparkle size={10} color="var(--accent)" duration={4} />
        404
      </p>
      <h1 className="font-display mt-4 text-4xl font-medium tracking-tight sm:text-6xl">
        We couldn&apos;t find <span className="iri-text italic">that page</span>
      </h1>
      <p className="mt-4 max-w-md text-muted">
        The role may have been filled or the link may be out of date.
      </p>
      <Link href="/jobs" className="btn btn-primary mt-8">
        Browse open roles
      </Link>
    </div>
  );
}
