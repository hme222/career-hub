import { Sparkle } from "@/components/sparkle";

export function SectionHeading({
  eyebrow,
  title,
  as: Tag = "h2",
}: {
  eyebrow?: string;
  title: string;
  as?: "h1" | "h2";
}) {
  return (
    <div>
      {eyebrow ? (
        <p className="eyebrow flex items-center gap-2">
          <Sparkle size={10} color="var(--accent)" duration={4} />
          {eyebrow}
        </p>
      ) : null}
      <Tag className="font-display mt-2 text-3xl font-medium tracking-tight sm:text-4xl">
        {title}
      </Tag>
    </div>
  );
}
