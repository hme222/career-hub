/**
 * Google Analytics "performance report" emails, read as numbers.
 *
 * Google sends one of these for the portfolio property every few weeks. The
 * figures are copied exactly as the email states them: nothing here is
 * computed, estimated or rounded, and the "change" values are Google's own
 * comparison with the previous period. A figure the email does not state is
 * left out rather than guessed.
 *
 * The email body is someone else's text. It is only ever split into cells and
 * matched against number shapes; page titles are shown as plain text.
 */

export type GaMetric = { value: string; change: string | null };
export type GaMetrics = { activeUsers?: GaMetric; newUsers?: GaMetric; avgEngagement?: GaMetric; events?: GaMetric };
export type GaPage = { title: string; views: number; activeUsers: number; bounceRate: string };
export type GaReportBody = { metrics: GaMetrics; pages: GaPage[] };
export type GaReport = GaReportBody & { id: string; date: string; period: string | null };

const METRIC_LABELS: [keyof GaMetrics, RegExp][] = [
  ["activeUsers", /^active users$/i],
  ["newUsers", /^new users$/i],
  ["avgEngagement", /^avg\.? engagement time$/i],
  ["events", /^events$/i],
];
const VALUE = /^(\d[\d,]*(\.\d+)?\s?[smh%]?|\d+m \d+s|\d+h \d+m)$/;
const CHANGE = /^[+\-−–]\s?\d[\d,]*(\.\d+)?%$/;
const COUNT = /^\d[\d,]*$/;
const PERCENT = /^\d+(\.\d+)?%$/;
const MAX_PAGES = 20;

/** "…report is in for November 7th - December 4th" gives "November 7th - December 4th". */
export function gaPeriodFromSubject(subject: string): string | null {
  const m = subject.match(/performance report (?:is in )?for (.{3,60})$/i);
  return m ? m[1].trim() : null;
}

function cells(text: string): string[] {
  return text
    .split(/[\n\t]+/)
    .map((c) => c.replace(/[ ​-‍﻿]/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

const toCount = (s: string) => Number(s.replace(/,/g, ""));
const isLabel = (c: string) => METRIC_LABELS.some(([, re]) => re.test(c));

function readMetrics(c: string[]): GaMetrics {
  const out: GaMetrics = {};
  const start = c.findIndex((x) => METRIC_LABELS[0][1].test(x));
  if (start < 0) return out;
  if (c[start + 1] !== undefined && isLabel(c[start + 1])) {
    // The labels sit in one row and the numbers in the next: read the label row, then one value (and its change, if stated) per label.
    const keys: (keyof GaMetrics)[] = [];
    let i = start;
    for (; i < c.length && isLabel(c[i]); i++) keys.push(METRIC_LABELS.find(([, re]) => re.test(c[i]))![0]);
    for (const key of keys) {
      if (c[i] === undefined || !VALUE.test(c[i])) break;
      const value = c[i++];
      const change = c[i] !== undefined && CHANGE.test(c[i]) ? c[i++] : null;
      out[key] = { value, change };
    }
    return out;
  }
  // Each label is followed directly by its own number.
  for (const [key, re] of METRIC_LABELS) {
    const i = c.findIndex((x) => re.test(x));
    if (i < 0 || c[i + 1] === undefined || !VALUE.test(c[i + 1])) continue;
    out[key] = { value: c[i + 1], change: c[i + 2] !== undefined && CHANGE.test(c[i + 2]) ? c[i + 2] : null };
  }
  return out;
}

function readPages(c: string[]): GaPage[] {
  const head = c.findIndex((x, i) => /^page\/screen name$/i.test(x) && /^views$/i.test(c[i + 1] ?? "") && /^active users$/i.test(c[i + 2] ?? "") && /^bounce rate$/i.test(c[i + 3] ?? ""));
  if (head < 0) return [];
  const pages: GaPage[] = [];
  for (let i = head + 4; i + 3 < c.length && pages.length < MAX_PAGES; i += 4) {
    const [title, views, users, bounce] = [c[i], c[i + 1], c[i + 2], c[i + 3]];
    if (COUNT.test(title) || !COUNT.test(views) || !COUNT.test(users) || !PERCENT.test(bounce)) break;
    pages.push({ title: title.slice(0, 120), views: toCount(views), activeUsers: toCount(users), bounceRate: bounce });
  }
  return pages;
}

/** The figures a report email states, or null when the text is not one of these reports. */
export function parseGaReport(text: string): GaReportBody | null {
  const c = cells(text);
  const metrics = readMetrics(c);
  const pages = readPages(c);
  return Object.keys(metrics).length || pages.length ? { metrics, pages } : null;
}
