import { SectionHeading } from "@/components/section-heading";
import { SideMenu, WithSideMenu, type SideMenuItem } from "@/components/side-menu";
import { capCents, capText, formatCents, formatDay, meterPercent, type Cap, type FriendRow, type FriendsData } from "@/lib/admin/friends";
import { InviteForm, RevokeButton, RevokeNotices } from "./friends-controls";

/** The signed-in Friends page body. Data comes from loadFriendsPage in src/lib/admin/friends.ts. */

const MENU: SideMenuItem[] = [
  { target: "friends", label: "Friends", emoji: "👥" },
  { target: "spend", label: "AI spend", emoji: "💸" },
  { target: "invites", label: "Add an invite", emoji: "✉️" },
  { target: "/dashboard", label: "Back to your hub", emoji: "🏠" },
];

function statusText(r: FriendRow): string {
  if (r.status === "invited") return "Invited, hasn't signed in yet";
  if (r.status === "revoked") return "Joined, invite revoked";
  const day = formatDay(r.joinedAt);
  return day ? `Joined ${day}` : "Joined";
}

/** `cap` null means there is no limit to compare against (spend under accounts not listed). */
function Meter({ label, spent, cap }: { label: string; spent: number; cap: Cap | null }) {
  const cents = cap ? capCents(cap) : null;
  const pct = meterPercent(spent, cents);
  const text =
    cents !== null ? `${formatCents(spent)} of ${formatCents(cents)}` : cap ? `${formatCents(spent)} spent; limit ${capText(cap)}` : `${formatCents(spent)} spent`;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
        <span className="min-w-0 break-all font-medium">{label}</span>
        <span className="tabular-nums text-[var(--muted)]">{text}</span>
      </div>
      {pct !== null ? (
        <div role="img" aria-label={`${label}: ${text} used this month`} className="mt-1.5 h-2 overflow-hidden rounded-full bg-foreground/10">
          <div className={`h-full rounded-full ${pct >= 100 ? "bg-red-600" : "bg-[var(--accent)]"}`} style={{ width: `${pct}%` }} />
        </div>
      ) : null}
    </div>
  );
}

function capLine(name: string, cap: Cap): string {
  return `${name}: ${capText(cap)}`;
}

export function FriendsView({ month, data }: { month: string; data: FriendsData }) {
  const { rows, spend, caps } = data;
  return (
    <WithSideMenu menu={<SideMenu title="Friends" items={MENU} />} wide="max-w-5xl">
      <SectionHeading eyebrow="Private · invite-only friends' hubs" title="Friends" as="h1" />

      <section id="friends" aria-labelledby="friends-h" className="mt-10 scroll-mt-28">
        <h2 id="friends-h" className="font-display text-2xl font-medium">Who&apos;s invited</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Revoking an invite means they can no longer sign in to the hub. It does not delete the account: they keep
          their account and data; deleting an account is a Terminal command: <code>npm run hosted-admin -- delete-user</code>
        </p>
        <RevokeNotices>
          {rows.length === 0 ? (
            <p className="glass mt-4 rounded-3xl p-6 text-sm">No one is invited yet, and no one has an account.</p>
          ) : (
            <div className="glass mt-4 overflow-x-auto rounded-3xl p-2 sm:p-4">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Invited friends and accounts</caption>
                <thead className="text-xs uppercase tracking-wide text-[var(--muted)]">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">Email</th>
                    <th scope="col" className="px-3 py-2 font-medium">Status</th>
                    <th scope="col" className="px-3 py-2 font-medium">Last signed in</th>
                    <th scope="col" className="px-3 py-2 font-medium">Invite</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.email} className="border-t border-foreground/10 align-top">
                      <th scope="row" className="break-all px-3 py-3 font-medium">{r.email}</th>
                      <td className="px-3 py-3">{statusText(r)}</td>
                      <td className="px-3 py-3 text-[var(--muted)]">{formatDay(r.lastSignInAt) ?? "never"}</td>
                      <td className="px-3 py-3">{r.invited ? <RevokeButton email={r.email} /> : <span className="text-[var(--muted)]">Revoked</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </RevokeNotices>
      </section>

      <section id="spend" aria-labelledby="spend-h" className="mt-14 scroll-mt-28">
        <h2 id="spend-h" className="font-display text-2xl font-medium">AI spend this month</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">{month} (UTC month), the same count as <code>npm run hosted-admin -- usage</code>.</p>
        <div className="glass mt-4 rounded-3xl p-6">
          <h3 className="text-sm font-medium">Limits as set on this Mac</h3>
          <p className="mt-1 text-sm">{capLine("Per person", caps.perUser)} · {capLine("Everyone together", caps.ceiling)}</p>
          <p className="mt-1 text-xs text-[var(--muted)]">The live site uses its own settings; if you changed them there, these may differ.</p>
        </div>
        <div className="glass mt-4 grid gap-5 rounded-3xl p-6">
          {spend.length === 0 ? <p className="text-sm text-[var(--muted)]">No one has an account yet, so there is no spend per person.</p> : null}
          {spend.map((s) => (
            <Meter key={s.email} label={s.email} spent={s.cents} cap={caps.perUser} />
          ))}
          {data.unlistedCents > 0 ? <Meter label="Accounts not listed above" spent={data.unlistedCents} cap={null} /> : null}
          <p className="text-sm">
            <span className="font-medium">Deleted accounts:</span> {formatCents(data.retiredCents)}
          </p>
          <div className="border-t border-foreground/10 pt-4">
            <Meter label="Total, everyone" spent={data.totalCents} cap={caps.ceiling} />
          </div>
        </div>
      </section>

      <section id="invites" aria-labelledby="invites-h" className="mt-14 scroll-mt-28">
        <h2 id="invites-h" className="font-display text-2xl font-medium">Add an invite</h2>
        <InviteForm />
      </section>
    </WithSideMenu>
  );
}

