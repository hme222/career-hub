import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Caps } from "@/lib/admin/friends";

vi.mock("server-only", () => ({}));
const { buildFriends } = await import("@/lib/admin/friends");

// The Server Actions are never called while rendering; stub them so no session or Supabase code loads.
vi.mock("./actions", () => ({ addInviteAction: vi.fn(), revokeInviteAction: vi.fn() }));
const { FriendsView } = await import("./friends-view");

function render(caps: Caps) {
  const data = buildFriends({
    invites: [{ email: "ann@example.test" }, { email: "bea@example.test" }],
    users: [
      { id: "u1", email: "ann@example.test", created_at: "2026-11-01T12:00:00Z", last_sign_in_at: null },
      { id: "u2", email: "gone@example.test", created_at: "2026-10-01T12:00:00Z", last_sign_in_at: "2026-12-02T12:00:00Z" },
    ],
    usage: [{ user_id: "u1", cents: 42 }],
    retired: [{ cents: 30 }],
    caps,
  });
  return renderToStaticMarkup(createElement(FriendsView, { month: "2026-12", data }));
}

const SET: Caps = { perUser: { kind: "cents", cents: 100 }, ceiling: { kind: "cents", cents: 500 } };

describe("FriendsView", () => {
  it("lists everyone in a table with plain statuses, and offers revoke only for invite rows", () => {
    const html = render(SET);
    expect(html).toContain("<table");
    expect(html).toContain('<th scope="row"');
    expect(html).toContain("Invited, hasn&#x27;t signed in yet");
    expect(html).toMatch(/Joined (Oct|Nov) \d+, 2026/);
    expect(html).toContain("Joined, invite revoked");
    expect(html.match(/Revoke invite: /g)?.length).toBe(2);
    expect(html).toContain("they keep their account and data; deleting an account is a");
    expect(html).toContain("npm run hosted-admin -- delete-user");
  });

  it("draws meters as labelled images with the amounts as visible text", () => {
    const html = render(SET);
    expect(html).toContain('role="img" aria-label="ann@example.test: $0.42 of $1.00 used this month"');
    expect(html).toContain("$0.42 of $1.00");
    expect(html).toContain("Deleted accounts:</span> $0.30");
    expect(html).toContain("$0.72 of $5.00");
    expect(html).toContain("Limits as set on this Mac");
    expect(html).toContain("The live site uses its own settings; if you changed them there, these may differ.");
  });

  it("says a missing cap reads as $0 (AI off), and draws no bar against it", () => {
    const html = render({ perUser: { kind: "missing" }, ceiling: { kind: "missing" } });
    expect(html).toContain("Per person: not set (reads as $0: AI off)");
    expect(html).toContain("Everyone together: not set (reads as $0: AI off)");
    expect(html).toContain("$0.42 spent; limit not set (reads as $0: AI off)");
    expect(html).not.toContain("limit not set)");
    expect(html).not.toContain('role="img"');
  });

  it("says a cap that is not a whole number reads as $0 (AI off), not that it is unset", () => {
    const html = render({ perUser: { kind: "invalid" }, ceiling: { kind: "cents", cents: 500 } });
    expect(html).toContain("Per person: not a whole number of cents (reads as $0: AI off)");
    expect(html).toContain("$0.72 of $5.00");
  });

  it("says revoking stops sign-in but keeps the account", () => {
    expect(render(SET)).toContain("they can no longer sign in to the hub");
  });

  it("has a labelled email field for new invites", () => {
    const html = render(SET);
    expect(html).toContain('<label for="invite-email"');
    expect(html).toContain('id="invite-email"');
  });
});
