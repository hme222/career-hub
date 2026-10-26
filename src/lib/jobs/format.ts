import type { SalaryRange } from "./types";

export function formatSalary(salary: SalaryRange): string {
  const fmt = (n: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: salary.currency,
      maximumFractionDigits: 0,
    }).format(n);

  return `${fmt(salary.min)} – ${fmt(salary.max)} / ${salary.period === "year" ? "yr" : "hr"}`;
}

export function formatPostedDate(isoDate: string): string {
  // Parse as UTC so the displayed day never shifts with the server timezone.
  const date = new Date(`${isoDate}T00:00:00Z`);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}
