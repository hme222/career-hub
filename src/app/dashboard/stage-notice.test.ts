import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ changeJobStage: vi.fn() }));
vi.mock("./program-actions", () => ({ addProgramAction: vi.fn(), updateProgramAction: vi.fn(), removeProgramAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { NOTICE_MS, noticeExpires, noticeText, StageNoticeProvider, undoForm } from "./stage-notice";
import { ConfirmStep } from "./confirm-step";
import { ProgramList } from "./programs-ui";

describe("stage notice", () => {
  it("says what moved and where", () => {
    expect(noticeText({ id: 3, title: "UX Researcher", stage: "applied", previous: "saved" })).toBe("Moved UX Researcher to Applied.");
  });

  it("undo sends the previous stage, and the closed reason only when going back to Closed", () => {
    expect(Object.fromEntries(undoForm({ id: 3, title: "T", stage: "applied", previous: "saved" }))).toEqual({ id: "3", stage: "saved" });
    expect(Object.fromEntries(undoForm({ id: 3, title: "T", stage: "saved", previous: "closed", previousReason: "rejected" }))).toEqual({ id: "3", stage: "closed", closedReason: "rejected" });
    expect(Object.fromEntries(undoForm({ id: 3, title: "T", stage: "saved", previous: "closed" }))).toEqual({ id: "3", stage: "closed" });
  });

  it("lasts about 10 seconds", () => {
    expect(NOTICE_MS).toBe(10_000);
  });

  it("does not time out while Undo is saving or after Undo failed, so the error stays visible", () => {
    expect(noticeExpires({ pending: false, error: false })).toBe(true);
    expect(noticeExpires({ pending: true, error: false })).toBe(false);
    expect(noticeExpires({ pending: false, error: true })).toBe(false);
  });

  it("renders an empty live region until something moves, so the move is announced", () => {
    const html = renderToStaticMarkup(createElement(StageNoticeProvider, null, createElement("p", null, "lists")));
    expect(html).toContain('role="status"');
    expect(html).toContain("lists");
    expect(html).not.toContain("Undo");
  });
});

describe("confirm step", () => {
  it("shows only the trigger until it is clicked", () => {
    const html = renderToStaticMarkup(createElement(ConfirmStep, { label: "Delete", question: "Delete this chat?", confirmLabel: "Yes, delete", onConfirm: vi.fn() }));
    expect(html).toContain(">Delete<");
    expect(html).not.toContain("Yes, delete");
  });

  it("asks before removing a program: no remove form is rendered up front", () => {
    const html = renderToStaticMarkup(
      createElement(ProgramList, {
        programs: [{ id: "p1", school: "Pratt", program: "MS IXD", stage: "researching", deadline: "", url: "", dates: [], notes: "", createdAt: "", updatedAt: "", mail: null, daysLeft: null }],
      }),
    );
    expect(html).toContain("Remove from my list");
    expect(html).not.toContain("Yes, remove");
    expect(html).not.toMatch(/<form[^>]*>\s*<input type="hidden" name="id" value="p1"\/>\s*<button[^>]*>Remove from my list/);
  });
});
