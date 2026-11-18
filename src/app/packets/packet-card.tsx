import { resumeText, type Block, type Packet } from "@/lib/packets/packets";
import { CopyButton } from "./copy-button";
import { MarkApplied } from "./mark-applied";

/** **bold** only; everything else is plain text, so a stranger's wording can never become markup. */
function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/).map((part, i) =>
        part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>,
      )}
    </>
  );
}

function ratingBadge(cell: string): string | null {
  const t = cell.toLowerCase();
  if (/^(met|strong|meets it|strong plus|met, )/.test(t)) return "badge-mint";
  if (/^(partial|partial plus|meets it only|ask|wide range)/.test(t)) return "badge-peach";
  if (/^(gap|\*\*likely a knockout)/.test(t) || t.includes("knockout")) return "badge-pink";
  return null;
}

function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="space-y-3">
      {blocks.map((b, i) => {
        if (b.kind === "p") return <p key={i}><Inline text={b.text} /></p>;
        if (b.kind === "ul") return <ul key={i} className="list-disc space-y-1 pl-5">{b.items.map((t, j) => <li key={j}><Inline text={t} /></li>)}</ul>;
        if (b.kind === "ol") return <ol key={i} className="list-decimal space-y-1 pl-5">{b.items.map((t, j) => <li key={j}><Inline text={t} /></li>)}</ol>;
        if (b.kind === "table") {
          const last = b.head.length - 1;
          return (
            <div key={i} className="overflow-x-auto">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <thead>
                  <tr className="text-[var(--muted)]">{b.head.map((h) => <th key={h} scope="col" className="pr-4 pb-2 font-normal">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {b.rows.map((r, j) => (
                    <tr key={j} className="border-t border-[var(--glass-border)] align-top">
                      {r.map((c, k) => {
                        const tone = k === last ? ratingBadge(c) : null;
                        return (
                          <td key={k} className="py-2 pr-4">
                            {tone ? <span className={`badge ${tone} whitespace-normal`}><Inline text={c} /></span> : <Inline text={c} />}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

const VERDICT_BADGE: Record<Packet["verdictLabel"], string> = { Strong: "badge-mint", Good: "badge-lilac", Review: "badge-neutral", Stretch: "badge-peach" };

export async function PacketCard({ p, today }: { p: Packet; today: string }) {
  const resume = await resumeText(p.resume);
  const rest = p.sections.filter((s) => !s.title.toLowerCase().startsWith("cover letter"));
  return (
    <section id={p.slug} className="glass scroll-mt-28 rounded-3xl p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="font-display text-2xl font-medium tracking-tight">{p.title}</h2>
        <span className={`badge ${VERDICT_BADGE[p.verdictLabel]}`}>{p.verdictLabel} fit</span>
      </div>
      <p className="mt-2 text-[var(--muted)]">{p.verdictLine}</p>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {p.posting ? <a href={p.posting} target="_blank" rel="noreferrer" className="underline">Open the posting</a> : null}
        {p.portfolioLink ? <span className="text-[var(--muted)]">Portfolio link: {p.portfolioLink}</span> : null}
        {p.pipelineId ? <span className="text-[var(--muted)]">Pipeline id {p.pipelineId}</span> : null}
      </p>

      {p.pipelineId ? <div className="mt-5"><MarkApplied pipelineId={p.pipelineId.trim()} company={p.title.split(",")[0]} today={today} /></div> : null}

      <div className="mt-6 grid gap-3">
        {p.coverLetter ? (
          <details open className="rounded-2xl bg-[var(--glass)] p-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
              <span>Cover letter</span>
              <CopyButton text={p.coverLetter.replace(/\[YOURS:[^\]]*\]/g, "").replace(/\s+\n/g, "\n")} label="Copy without [YOURS] notes" />
            </summary>
            <div className="mt-3 whitespace-pre-line text-[0.95rem] leading-relaxed">
              {p.coverLetter.split(/(\[YOURS:[^\]]*\])/).map((part, i) =>
                part.startsWith("[YOURS") ? <mark key={i} className="rounded px-1" style={{ background: "color-mix(in oklab, var(--butter) 55%, transparent)", color: "inherit" }}>{part}</mark> : <span key={i}>{part}</span>,
              )}
            </div>
          </details>
        ) : null}

        <details className="rounded-2xl bg-[var(--glass)] p-4">
          <summary className="cursor-pointer font-medium">
            Resume {p.resume ? <span className="text-xs font-normal text-[var(--muted)]">· {p.resume}</span> : null}
          </summary>
          {resume ? (
            <div className="mt-3 space-y-1.5 text-sm">{resume.map((l, i) => <p key={i}>{l}</p>)}</div>
          ) : (
            <p className="mt-3 text-sm text-[var(--muted)]">The resume file was not found in Downloads. Build it with python3 -I application-docs/build_role_resumes.py &lt;job id&gt;.</p>
          )}
        </details>

        {rest.map((s) => (
          <details key={s.title} className="rounded-2xl bg-[var(--glass)] p-4" open={s.title === "Verdict" || s.title === "Before you apply"}>
            <summary className="cursor-pointer font-medium">{s.title}</summary>
            <div className="mt-3 text-[0.95rem] leading-relaxed"><Blocks blocks={s.blocks} /></div>
          </details>
        ))}
      </div>
      <p className="mt-4 text-xs text-[var(--muted)]">Draft only. Nothing here has been sent. You edit application-docs/packets/{p.slug}.md and you press submit.</p>
    </section>
  );
}

