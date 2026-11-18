/** Browser-safe program types and labels (no Node imports), shared by the store and the client UI. */

export const PROGRAM_STAGES = ["researching", "preparing", "applied", "interview", "admitted", "waitlisted", "declined", "not-admitted"] as const;
export type ProgramStage = (typeof PROGRAM_STAGES)[number];

export const STAGE_LABEL: Record<ProgramStage, string> = {
  researching: "Researching",
  preparing: "Preparing application",
  applied: "Applied",
  interview: "Interview",
  admitted: "Admitted",
  waitlisted: "Waitlisted",
  declined: "I declined",
  "not-admitted": "Not admitted",
};

export type Program = {
  id: string;
  school: string;
  program: string;
  stage: ProgramStage;
  /** ISO date YYYY-MM-DD, or "" when unknown. */
  deadline: string;
  url: string;
  /** More dates you track for this program: fee waiver, financial aid, info session, decision, deposit. */
  dates: { date: string; label: string }[];
  /** Your own words. */
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type ProgramInput = Omit<Program, "id" | "createdAt" | "updatedAt">;

export const datesText = (d: { date: string; label: string }[]): string => d.map((x) => `${x.date} ${x.label}`).join("\n");
