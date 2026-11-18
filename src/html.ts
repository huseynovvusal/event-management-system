import type { Response } from "express";

// ---------- Safe HTML ----------

/** HTML that is already escaped and can be inserted as it is. */
export class Html {
  constructor(readonly text: string) {}
}

type Part = Html | string | number | null | undefined | false | Part[];

/** Template tag: html`<p>${value}</p>` escapes every value, so data can never inject HTML. */
export function html(strings: TemplateStringsArray, ...parts: Part[]): Html {
  let out = strings[0];
  parts.forEach((part, i) => {
    out += toText(part) + strings[i + 1];
  });
  return new Html(out);
}

function toText(part: Part): string {
  if (part instanceof Html) return part.text;
  if (Array.isArray(part)) return part.map(toText).join("");
  if (part === null || part === undefined || part === false) return "";
  return String(part).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Adds a boolean attribute such as `selected` when the condition holds. */
export const attr = (on: boolean, name: string) => (on ? new Html(` ${name}`) : "");

// ---------- Per-request state (kept in cookies) ----------

export interface User {
  id: number;
  name: string;
  isOrganizer: boolean;
  organization: string | null;
  isSpeaker: boolean;
}

/** A one-time message shown after an action, together with the SQL the action ran. */
export interface Notice {
  kind: "ok" | "error" | "db-error";
  text: string;
  sql: string[];
}

declare global {
  namespace Express {
    interface Locals {
      user?: User;
      notice?: Notice;
    }
  }
}

/** Keeps a notice for the next page: every action redirects after it runs. */
export function notify(res: Response, notice: Notice) {
  res.cookie("notice", JSON.stringify(notice), { httpOnly: true, sameSite: "lax" });
}

/** Link to the "choose a user" page that comes back to the current page. */
export const switchUserLink = (res: Response) =>
  `/user?next=${encodeURIComponent(res.req.originalUrl)}`;

// ---------- Page layout ----------

type Nav = "events" | "tickets" | "new" | "reports";

interface Page {
  title: string;
  nav?: Nav;
  body: Html;
  sql?: string[];
  status?: number;
}

export function render(res: Response, { title, nav, body, sql = [], status = 200 }: Page) {
  const { user, notice } = res.locals;
  const link = (href: string, key: Nav, label: string) =>
    html`<a href="${href}"${attr(nav === key, 'aria-current="page"')}>${label}</a>`;

  const page = html`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · Event Management System</title>
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="/fonts/fredoka/600.css">
  <link rel="stylesheet" href="/fonts/andika/400.css">
  <link rel="stylesheet" href="/fonts/andika/700.css">
  <link rel="stylesheet" href="/style.css">
</head>
<body>
  <header class="top">
    <div class="wrap top-row">
      <a class="brand" href="/events">Event Management System</a>
      <nav>
        ${link("/events", "events", "Events")}
        ${link("/tickets", "tickets", "My tickets")}
        ${link("/events/new", "new", "New event")}
        ${link("/reports", "reports", "Reports")}
      </nav>
      <div class="who">
        ${user
          ? html`Acting as <strong>${user.name}</strong> #${user.id} · <a href="${switchUserLink(res)}">switch</a>`
          : html`<a href="${switchUserLink(res)}">Choose a user</a>`}
      </div>
    </div>
  </header>
  <main class="wrap">
    ${notice ? noticeBox(notice) : ""}
    ${body}
    ${sql.length > 0 &&
    html`<details class="sql">
      <summary>SQL used on this page (${sql.length} ${sql.length === 1 ? "statement" : "statements"})</summary>
      <pre>${sql.join("\n\n")}</pre>
    </details>`}
  </main>
  <footer class="wrap foot">
    <span>Vusal Huseynov · Database Management Systems, Baku Higher Oil School</span>
    <span>Event Management System</span>
  </footer>
</body>
</html>`;
  res.status(status).type("html").send(page.text);
}

function noticeBox({ kind, text, sql }: Notice) {
  return html`
    <div class="notice ${kind}" role="${kind === "ok" ? "status" : "alert"}">
      <span class="notice-icon">${icon(kind === "ok" ? "check" : "cross")}</span>
      <div>
        ${kind === "db-error" ? html`<strong>Rejected by PostgreSQL</strong><p class="db-msg">${text}</p>` : html`<p>${text}</p>`}
        ${sql.length > 0 && html`<details><summary>SQL</summary><pre>${sql.join("\n\n")}</pre></details>`}
      </div>
    </div>`;
}

/** Shown instead of a page that needs to know who the user is. */
export function chooseUserFirst(res: Response, title: string, nav: Nav, why: string) {
  render(res, {
    title,
    nav,
    body: html`
      <h1>${title}</h1>
      <p class="lead">${why}</p>
      <p><a class="button secondary" href="${switchUserLink(res)}">Choose a user</a></p>`,
  });
}

// ---------- Formatting ----------

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-01 16:00:00" → "Tue 1 Dec 2026" */
export function day(ts: string) {
  const [y, m, d] = ts.slice(0, 10).split("-").map(Number);
  return `${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS[m - 1]} ${y}`;
}

/** "2026-12-01 16:00:00" → "16:00" */
export const time = (ts: string) => ts.slice(11, 16);

/** "Tue 1 Dec 2026, 16:00–20:00" */
export function period(start: string, end: string) {
  return start.slice(0, 10) === end.slice(0, 10)
    ? `${day(start)}, ${time(start)}–${time(end)}`
    : `${day(start)}, ${time(start)} – ${day(end)}, ${time(end)}`;
}

/** "2026-10" → "Oct 2026" */
export const month = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

export const int = (n: number) => n.toLocaleString("en-US");

export const amount = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const money = (n: number) => `${amount(n)} AZN`;

// ---------- Small visual pieces ----------

const TONES: Record<string, string> = {
  scheduled: "blue",
  confirmed: "green",
  completed: "green",
  pending: "yellow",
  draft: "yellow",
  cancelled: "red",
  failed: "red",
};

/** Status as stored in the database. A completed event is simply over, so it stays gray. */
export function badge(status: string, kind: "event" | "booking" | "payment" = "booking") {
  const tone = kind === "event" && status === "completed" ? "gray" : (TONES[status] ?? "gray");
  return html`<span class="badge ${tone}">${status}</span>`;
}

/** Five-bar meter of seats sold: yellow from 80 %, red when sold out (the thresholds of Q15). */
export function meter(sold: number, total: number) {
  const share = total > 0 ? Math.min(1, sold / total) : 0;
  const filled = share >= 1 ? 5 : Math.min(4, Math.ceil(share * 5));
  const level = share >= 1 ? "full" : share >= 0.8 ? "high" : "";
  return html`<span class="meter ${level}" role="img" aria-label="${int(sold)} of ${int(total)} seats sold" title="${int(sold)} of ${int(total)} seats sold">${[1, 2, 3, 4, 5].map(
    (n) => html`<span class="${n <= filled ? "on" : ""}"></span>`,
  )}</span>`;
}

/** Horizontal bar for report tables, scaled to the largest value in the table. */
export function bar(value: number, max: number, label: string) {
  const width = max > 0 ? (100 * value) / max : 0;
  return html`<div class="bar" style="width: ${width.toFixed(1)}%" title="${label}"></div>`;
}

/** Line sketches, drawn in the ink color. */
const ICONS = {
  check: '<path d="M4 10.5l4 4 8-9"/>',
  cross: '<path d="M5 5l10 10M15 5L5 15"/>',
};

export function icon(name: keyof typeof ICONS) {
  return new Html(
    `<svg class="icon" viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`,
  );
}
