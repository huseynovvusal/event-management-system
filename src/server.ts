import express, { type NextFunction, type Request, type Response } from "express";
import path from "node:path";
import { pool } from "./db";
import { html, render } from "./html";
import { events } from "./routes/events";
import { newEvent } from "./routes/new-event";
import { reports } from "./routes/reports";
import { tickets } from "./routes/tickets";
import { findUser, users } from "./routes/users";

const app = express();
const root = path.join(import.meta.dirname, "..");
app.use(express.static(path.join(root, "public")));
app.use("/fonts", express.static(path.join(root, "node_modules", "@fontsource"))); // Fredoka and Andika, served locally
app.use(express.urlencoded({ extended: false }));

// Every request: read the one-time notice and the user we act as (both live in cookies)
app.use(async (req, res, next) => {
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.notice) {
    res.clearCookie("notice");
    try {
      res.locals.notice = JSON.parse(cookies.notice);
    } catch {}
  }
  if (/^\d+$/.test(cookies.user_id ?? "")) {
    res.locals.user = await findUser(Number(cookies.user_id));
  }
  next();
});

app.get("/", (req, res) => res.redirect("/events"));
app.use(newEvent); // before `events`, so /events/new is not read as /events/:id
app.use(events);
app.use(tickets);
app.use(reports);
app.use(users);

app.use((req, res) => {
  render(res, {
    title: "Not found",
    status: 404,
    body: html`<h1>Not found</h1><p><a href="/events">Back to the events</a></p>`,
  });
});

app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
  console.error(err);
  render(res, {
    title: "Error",
    status: 500,
    body: html`<h1>Something went wrong</h1><pre class="error-text">${err.message}</pre>`,
  });
});

function parseCookies(header = "") {
  const cookies: Record<string, string> = {};
  for (const pair of header.split(";")) {
    const i = pair.indexOf("=");
    if (i < 1) continue;
    try {
      cookies[pair.slice(0, i).trim()] = decodeURIComponent(pair.slice(i + 1).trim());
    } catch {}
  }
  return cookies;
}

// ---------- Start: check the database first, then listen ----------

try {
  const { rows } = await pool.query(
    "SELECT current_database() AS name, (SELECT COUNT(*) FROM events) AS events",
  );
  console.log(`Connected to database "${rows[0].name}" (${rows[0].events} events).`);
} catch (err) {
  console.error(`Cannot read the events table: ${(err as Error).message}`);
  console.error("Check DATABASE_URL in your .env file (see .env.example).");
  process.exit(1);
}

const needed = [
  "v_event_overview", "v_user_booking_history", "fn_remaining_seats", "fn_event_revenue",
  "sp_book_tickets", "sp_cancel_booking", "sp_cancel_event",
];
const { rows: missing } = await pool.query(
  `SELECT name FROM unnest($1::text[]) AS name
   WHERE to_regclass(name) IS NULL
     AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = name)`,
  [needed],
);
if (missing.length > 0) {
  console.warn(`Missing in this database: ${missing.map((m) => m.name).join(", ")}. Run scripts 03 to 06 first.`);
}

const port = Number(process.env.PORT) || 3000;
app.listen(port, (err) => {
  if (err) throw err;
  console.log(`Demo running at http://localhost:${port}`);
});
