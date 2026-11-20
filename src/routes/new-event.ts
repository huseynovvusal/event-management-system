import { Router, type Response } from "express";
import { Db, isDbError } from "../db";
import { attr, chooseUserFirst, html, int, notify, render, switchUserLink } from "../html";

export const newEvent = Router();

/** The form fields, kept as text so the form can be shown again after an error. */
const FIELDS = [
  "title", "category_id", "venue_id", "start", "end",
  "standard_price", "standard_qty", "vip_price", "vip_qty", "student_price", "student_qty",
] as const;
type Form = Record<(typeof FIELDS)[number], string>;

const TICKET_TYPES = [
  { name: "Standard", price: "standard_price", qty: "standard_qty" },
  { name: "VIP", price: "vip_price", qty: "vip_qty" },
  { name: "Student", price: "student_price", qty: "student_qty" },
] as const;

function emptyForm(): Form {
  const nextWeek = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  const date = `${nextWeek.getFullYear()}-${pad(nextWeek.getMonth() + 1)}-${pad(nextWeek.getDate())}`;
  const form = Object.fromEntries(FIELDS.map((f) => [f, ""])) as Form;
  return { ...form, start: `${date}T18:00`, end: `${date}T20:00`, standard_price: "20.00", standard_qty: "100" };
}

newEvent.get("/events/new", async (req, res) => {
  const user = res.locals.user;
  if (!user) {
    return chooseUserFirst(res, "New event", "new", "Events are created by an organizer. Choose the user you act as first.");
  }
  await showForm(res, emptyForm());
});

newEvent.post("/events/new", async (req, res) => {
  const user = res.locals.user;
  if (!user) return res.redirect("/user?next=/events/new");

  const form = Object.fromEntries(FIELDS.map((f) => [f, String(req.body?.[f] ?? "").trim()])) as Form;
  const orNull = (value: string) => (value === "" ? null : value);
  // VIP and Student are optional: a row with both fields empty is skipped
  const types = TICKET_TYPES.filter((t) => form[t.price] !== "" || form[t.qty] !== "");

  const db = new Db();
  try {
    const eventId = await db.transaction(async (query) => {
      const [event] = await query<{ event_id: number }>(
        `
        INSERT INTO events (organizer_id, venue_id, category_id, title, start_time, end_time)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING event_id`,
        [user.id, form.venue_id, form.category_id, form.title, form.start, form.end],
      );
      for (const t of types) {
        await query(
          `
          INSERT INTO ticket_types (event_id, name, price, quantity)
          VALUES ($1, $2, $3, $4)`,
          [event.event_id, t.name, orNull(form[t.price]), orNull(form[t.qty])],
        );
      }
      return event.event_id;
    });
    notify(res, { kind: "ok", text: `Event #${eventId} is created with ${types.length} ticket type(s).`, sql: db.log });
    res.redirect(`/events/${eventId}`);
  } catch (err) {
    if (!isDbError(err)) throw err;
    // Show the same form again, with the error and the rolled-back transaction
    res.locals.notice = { kind: "db-error", text: err.message, sql: db.log };
    await showForm(res, form);
  }
});

async function showForm(res: Response, form: Form) {
  const user = res.locals.user!;
  const db = new Db();
  const [categories, venues] = await Promise.all([
    db.query<{ category_id: number; name: string }>("SELECT category_id, name FROM categories ORDER BY name"),
    db.query<{ venue_id: number; name: string; city: string; capacity: number }>(
      "SELECT venue_id, name, city, capacity FROM venues ORDER BY city, name",
    ),
  ]);
  const cities = [...new Set(venues.map((v) => v.city))];

  render(res, {
    title: "New event",
    nav: "new",
    sql: db.log,
    body: html`
      <h1>New event</h1>
      <p class="lead">The event and its ticket types are saved in one transaction. If PostgreSQL rejects any statement (venue clash, capacity, a CHECK or a foreign key), everything is rolled back.</p>

      <form class="panel form-grid" method="post" action="/events/new">
        <label class="wide">Title
          <input name="title" value="${form.title}" required maxlength="150" placeholder="e.g. Caspian Data Meetup 2027">
        </label>
        <label>Category
          <select name="category_id" required>
            <option value="">Choose…</option>
            ${categories.map((c) => html`<option value="${c.category_id}"${attr(String(c.category_id) === form.category_id, "selected")}>${c.name}</option>`)}
          </select>
        </label>
        <label>Venue
          <select name="venue_id" required>
            <option value="">Choose…</option>
            ${cities.map(
              (city) => html`
            <optgroup label="${city}">
              ${venues
                .filter((v) => v.city === city)
                .map((v) => html`<option value="${v.venue_id}"${attr(String(v.venue_id) === form.venue_id, "selected")}>${v.name} · ${int(v.capacity)} seats · #${v.venue_id}</option>`)}
            </optgroup>`,
            )}
          </select>
        </label>
        <label>Starts <input type="datetime-local" name="start" value="${form.start}" required></label>
        <label>Ends <input type="datetime-local" name="end" value="${form.end}" required></label>

        <fieldset class="wide">
          <legend>Ticket types</legend>
          <table class="plain">
            <thead><tr><th></th><th>Price (AZN)</th><th>Quantity</th></tr></thead>
            <tbody>
              ${TICKET_TYPES.map(
                (t) => html`
              <tr>
                <td>${t.name}</td>
                <td><input type="number" step="0.01" name="${t.price}" value="${form[t.price]}"${attr(t.name === "Standard", "required")} aria-label="${t.name} price"></td>
                <td><input type="number" step="1" name="${t.qty}" value="${form[t.qty]}"${attr(t.name === "Standard", "required")} aria-label="${t.name} quantity"></td>
              </tr>`,
              )}
            </tbody>
          </table>
          <p class="hint">Leave VIP and Student empty to skip them. The quantities together may not exceed the venue capacity.</p>
        </fieldset>

        <div class="wide actions">
          <button type="submit">Create event</button>
          <span class="hint">
            Organizer: ${user.name} (#${user.id})
            ${user.isOrganizer
              ? ""
              : html`· <strong>not an organizer</strong>, so the foreign key <code>events.organizer_id → organizers</code> will reject it. <a href="${switchUserLink(res)}">Switch user</a>`}
          </span>
        </div>
      </form>`,
  });
}
