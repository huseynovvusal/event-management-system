import { Router } from "express";
import { Db, isDbError } from "../db";
import {
  amount, attr, badge, day, html, int, meter, money, notify, period, render, switchUserLink, time,
} from "../html";

export const events = Router();

const PAGE_SIZE = 25;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

// ---------- Browse: the view v_event_overview + the sales label of Q15 ----------

interface EventRow {
  event_id: number;
  title: string;
  category: string;
  venue: string;
  city: string;
  start_time: string;
  status: string;
  total_seats: number;
  tickets_sold: number;
  seats_left: number;
  sales_label: string;
}

events.get("/events", async (req, res) => {
  const q = text(req.query.q);
  const category = text(req.query.category);
  const city = text(req.query.city);
  const all = req.query.show === "all";
  const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);

  const where: string[] = [];
  const params: unknown[] = [];
  if (!all) where.push("status = 'scheduled'", "start_time >= CURRENT_DATE");
  if (q) {
    params.push(`%${q}%`);
    where.push(`title ILIKE $${params.length}`);
  }
  if (category) {
    params.push(category);
    where.push(`category = $${params.length}`);
  }
  if (city) {
    params.push(city);
    where.push(`city = $${params.length}`);
  }

  const db = new Db();
  const [categories, cities, rows] = await Promise.all([
    db.query<{ name: string }>("SELECT name FROM categories ORDER BY name"),
    db.query<{ city: string }>("SELECT DISTINCT city FROM venues ORDER BY city"),
    db.query<EventRow>(
      `
    SELECT event_id, title, category, venue, city, start_time, status,
           total_seats, tickets_sold, seats_left,
           CASE
             WHEN tickets_sold = total_seats        THEN 'Sold out'
             WHEN tickets_sold >= 0.8 * total_seats THEN 'Almost full'
             WHEN tickets_sold >= 0.4 * total_seats THEN 'Selling well'
             ELSE                                        'Plenty of seats'
           END AS sales_label
    FROM v_event_overview
    ${where.length > 0 ? `WHERE ${where.join("\n      AND ")}` : ""}
    ORDER BY start_time${all ? " DESC" : ""}, title
    LIMIT ${PAGE_SIZE + 1} OFFSET ${(page - 1) * PAGE_SIZE}`,
      params,
    ),
  ]);

  const shown = rows.slice(0, PAGE_SIZE);
  const pageLink = (n: number) => {
    const query = new URLSearchParams({ q, category, city, show: all ? "all" : "", page: String(n) });
    for (const [key, value] of [...query]) if (!value || (key === "page" && value === "1")) query.delete(key);
    return `/events?${query}`;
  };

  render(res, {
    title: "Events",
    nav: "events",
    sql: db.log,
    body: html`
      <h1>Events</h1>
      <p class="lead">Read from the view <code>v_event_overview</code>. Seats left are the ticket quantities minus the tickets of bookings that are not cancelled.</p>

      <form class="filters" method="get" action="/events">
        <input type="search" name="q" value="${q}" placeholder="Search by title" aria-label="Search by title">
        <select name="category" aria-label="Category">
          <option value="">All categories</option>
          ${categories.map((c) => html`<option${attr(c.name === category, "selected")}>${c.name}</option>`)}
        </select>
        <select name="city" aria-label="City">
          <option value="">All cities</option>
          ${cities.map((c) => html`<option${attr(c.city === city, "selected")}>${c.city}</option>`)}
        </select>
        <select name="show" aria-label="Which events">
          <option value="">Upcoming</option>
          <option value="all"${attr(all, "selected")}>All, also past and cancelled</option>
        </select>
        <button type="submit">Search</button>
      </form>

      ${shown.length === 0
        ? html`<p class="empty">No events match these filters.</p>`
        : html`
      <div class="scroll">
        <table>
          <thead>
            <tr><th>Date</th><th>Event</th><th>Venue</th><th class="num">Seats left</th><th>Sales</th></tr>
          </thead>
          <tbody>
            ${shown.map(
              (e) => html`
            <tr>
              <td class="nowrap">${day(e.start_time)}<div class="muted">${time(e.start_time)}</div></td>
              <td><a href="/events/${e.event_id}">${e.title}</a><div class="muted">${e.category} · #${e.event_id}</div></td>
              <td>${e.venue}<div class="muted">${e.city}</div></td>
              <td class="num">${int(e.seats_left)}<div class="muted">of ${int(e.total_seats)}</div></td>
              <td class="nowrap">${e.status === "scheduled" ? html`${meter(e.tickets_sold, e.total_seats)} ${e.sales_label}` : badge(e.status, "event")}</td>
            </tr>`,
            )}
          </tbody>
        </table>
      </div>`}

      <nav class="pager" aria-label="Pages">
        ${page > 1 ? html`<a href="${pageLink(page - 1)}">Previous page</a>` : html`<span></span>`}
        <span class="muted">Page ${page}</span>
        ${rows.length > PAGE_SIZE ? html`<a href="${pageLink(page + 1)}">Next page</a>` : html`<span></span>`}
      </nav>`,
  });
});

// ---------- Book: one event, its ticket types and the booking ----------

interface EventDetail {
  event_id: number;
  title: string;
  status: string;
  start_time: string;
  end_time: string;
  category: string;
  venue: string;
  city: string;
  capacity: number;
  organizer: string;
  organization_name: string | null;
  revenue: number;
}

interface TicketTypeRow {
  ticket_type_id: number;
  name: string;
  price: number;
  quantity: number;
  seats_left: number;
}

interface SessionRow {
  title: string;
  start_time: string;
  end_time: string;
  speakers: string | null;
}

events.get("/events/:id", async (req, res, next) => {
  const id = req.params.id;
  if (!/^\d+$/.test(id)) return next();

  const db = new Db();
  const [event] = await db.query<EventDetail>(
    `
    SELECT e.event_id, e.title, e.status, e.start_time, e.end_time,
           c.name AS category, v.name AS venue, v.city, v.capacity,
           u.full_name AS organizer, o.organization_name,
           fn_event_revenue(e.event_id) AS revenue
    FROM events e
    JOIN categories c ON c.category_id = e.category_id
    JOIN venues v     ON v.venue_id    = e.venue_id
    JOIN organizers o ON o.user_id     = e.organizer_id
    JOIN users u      ON u.user_id     = o.user_id
    WHERE e.event_id = $1`,
    [id],
  );
  if (!event) return next();

  const types = await db.query<TicketTypeRow>(
    `
    SELECT ticket_type_id, name, price, quantity,
           fn_remaining_seats(ticket_type_id) AS seats_left
    FROM ticket_types
    WHERE event_id = $1
    ORDER BY ticket_type_id`,
    [id],
  );

  const sessions = await db.query<SessionRow>(
    `
    SELECT s.title, s.start_time, s.end_time,
           string_agg(u.full_name || COALESCE(' (' || sp.expertise || ')', ''), ', '
                      ORDER BY u.full_name) AS speakers
    FROM sessions s
    LEFT JOIN session_speakers ss ON ss.session_id = s.session_id
    LEFT JOIN speakers sp         ON sp.user_id    = ss.speaker_id
    LEFT JOIN users u             ON u.user_id     = sp.user_id
    WHERE s.event_id = $1
    GROUP BY s.session_id
    ORDER BY s.start_time`,
    [id],
  );

  const seats = types.reduce((sum, t) => sum + t.quantity, 0);
  const left = types.reduce((sum, t) => sum + t.seats_left, 0);
  const user = res.locals.user;

  render(res, {
    title: event.title,
    nav: "events",
    sql: db.log,
    body: html`
      <p class="crumbs"><a href="/events">Events</a> / #${event.event_id}</p>
      <h1>${event.title} ${badge(event.status, "event")}</h1>
      <p class="meta">
        ${event.category} · ${period(event.start_time, event.end_time)}<br>
        ${event.venue}, ${event.city} (capacity ${int(event.capacity)}) ·
        organized by ${event.organizer}${event.organization_name ? `, ${event.organization_name}` : ""}
      </p>

      <dl class="stats">
        <div><dt>Seats</dt><dd>${int(seats)}</dd></div>
        <div><dt>Sold</dt><dd>${int(seats - left)}</dd></div>
        <div><dt>Left</dt><dd>${int(left)}</dd></div>
        <div><dt>Revenue</dt><dd>${amount(event.revenue)} <small>AZN</small></dd></div>
      </dl>

      <h2>Tickets</h2>
      <div class="scroll">
        <table>
          <thead>
            <tr><th>Type</th><th class="num">Price</th><th class="num">Quantity</th><th class="num">Left</th><th><span class="sr-only">Sold</span></th><th></th></tr>
          </thead>
          <tbody>
            ${types.map(
              (t) => html`
            <tr>
              <td>${t.name}<div class="muted">#${t.ticket_type_id}</div></td>
              <td class="num">${money(t.price)}</td>
              <td class="num">${int(t.quantity)}</td>
              <td class="num">${int(t.seats_left)}</td>
              <td>${meter(t.quantity - t.seats_left, t.quantity)}</td>
              <td class="actions-cell"><button type="button" class="small" data-book="${t.ticket_type_id}">Book</button></td>
            </tr>`,
            )}
          </tbody>
        </table>
      </div>
      <p class="hint">"Left" is <code>fn_remaining_seats(ticket_type_id)</code> and revenue is <code>fn_event_revenue(event_id)</code>.</p>

      <dialog id="book-dialog" aria-labelledby="book-title">
        <form class="stack" method="post" action="/events/${event.event_id}/book">
          <h2 id="book-title">Book tickets</h2>
          <label>Ticket type
            <select name="ticket_type_id">
              ${types.map(
                (t) => html`<option value="${t.ticket_type_id}">${t.name} · ${money(t.price)} · ${t.seats_left > 0 ? `${int(t.seats_left)} left` : "sold out"}</option>`,
              )}
            </select>
          </label>
          <div class="row">
            <label>Quantity <input type="number" name="quantity" value="1" required></label>
            <label>Payment
              <select name="method">
                <option value="card">card</option>
                <option value="cash">cash</option>
                <option value="bank_transfer">bank transfer</option>
              </select>
            </label>
          </div>
          <p class="hint">
            ${user ? html`As ${user.name} (#${user.id}).` : html`<a href="${switchUserLink(res)}">Choose a user</a> first.`}
            Runs <code>CALL sp_book_tickets(...)</code>, which checks the quantity, the event status and the free seats.
          </p>
          <div class="dialog-actions">
            <button type="button" class="secondary" data-close>Close</button>
            <button type="submit">Book</button>
          </div>
        </form>
      </dialog>
      <script>
        // "Book" on a row opens the dialog with that ticket type selected
        const dialog = document.getElementById("book-dialog");
        for (const button of document.querySelectorAll("[data-book]")) {
          button.addEventListener("click", () => {
            dialog.querySelector("select[name=ticket_type_id]").value = button.dataset.book;
            dialog.showModal();
          });
        }
        dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
      </script>

      ${sessions.length > 0 &&
      html`
      <h2>Programme</h2>
      <div class="scroll">
        <table>
          <thead><tr><th>Time</th><th>Session</th><th>Speakers</th></tr></thead>
          <tbody>
            ${sessions.map(
              (s) => html`
            <tr>
              <td class="nowrap">${time(s.start_time)}–${time(s.end_time)}</td>
              <td>${s.title}</td>
              <td>${s.speakers ?? html`<span class="muted">none yet</span>`}</td>
            </tr>`,
            )}
          </tbody>
        </table>
      </div>`}

      ${event.status !== "cancelled" &&
      html`
      <h2>Cancel event</h2>
      <form class="danger-zone" method="post" action="/events/${event.event_id}/cancel"
            onsubmit="return confirm('Cancel this event, cancel all its bookings and refund the payments?')">
        <p>Runs <code>CALL sp_cancel_event(${event.event_id})</code>: the event and all its bookings are cancelled and every completed payment is refunded, in one transaction.</p>
        <button type="submit" class="danger">Cancel event</button>
      </form>`}`,
  });
});

events.post("/events/:id/book", async (req, res, next) => {
  const id = req.params.id;
  if (!/^\d+$/.test(id)) return next();
  const back = `/events/${id}`;

  const user = res.locals.user;
  if (!user) {
    notify(res, { kind: "error", text: "Choose who you are booking as first.", sql: [] });
    return res.redirect(`/user?next=${encodeURIComponent(back)}`);
  }

  const db = new Db();
  try {
    const [{ p_booking_id: bookingId }] = await db.query<{ p_booking_id: number }>(
      "CALL sp_book_tickets($1, $2, $3, $4, NULL)",
      [user.id, req.body.ticket_type_id, req.body.quantity, req.body.method],
    );
    // Read the result back: the booking status is set by the trigger trg_payments_sync_booking
    const [booking] = await db.query(
      `
      SELECT b.status, p.status AS payment_status, p.amount,
             string_agg(t.code, ', ' ORDER BY t.ticket_id) AS codes
      FROM bookings b
      JOIN tickets t       ON t.booking_id = b.booking_id
      LEFT JOIN payments p ON p.booking_id = b.booking_id
      WHERE b.booking_id = $1
      GROUP BY b.status, p.status, p.amount`,
      [bookingId],
    );
    const payment = booking.payment_status
      ? `payment of ${money(booking.amount)} is ${booking.payment_status}`
      : "free tickets, no payment needed";
    notify(res, {
      kind: "ok",
      text: `Booking #${bookingId} is ${booking.status} (${payment}). Ticket codes: ${booking.codes}.`,
      sql: db.log,
    });
  } catch (err) {
    if (!isDbError(err)) throw err;
    notify(res, { kind: "db-error", text: err.message, sql: db.log });
  }
  res.redirect(back);
});

events.post("/events/:id/cancel", async (req, res, next) => {
  const id = req.params.id;
  if (!/^\d+$/.test(id)) return next();

  const db = new Db();
  try {
    await db.query("CALL sp_cancel_event($1)", [id]);
    const [result] = await db.query(
      `
      SELECT COUNT(DISTINCT b.booking_id) AS bookings,
             COUNT(DISTINCT b.booking_id) FILTER (WHERE b.status <> 'cancelled') AS active,
             COUNT(DISTINCT p.payment_id) FILTER (WHERE p.status = 'refunded') AS refunded
      FROM ticket_types tt
      JOIN tickets t       ON t.ticket_type_id = tt.ticket_type_id
      JOIN bookings b      ON b.booking_id     = t.booking_id
      LEFT JOIN payments p ON p.booking_id     = b.booking_id
      WHERE tt.event_id = $1`,
      [id],
    );
    notify(res, {
      kind: "ok",
      text: `Event #${id} is cancelled. Of its ${int(result.bookings)} bookings, ${int(result.active)} are still active, and ${int(result.refunded)} payments are refunded.`,
      sql: db.log,
    });
  } catch (err) {
    if (!isDbError(err)) throw err;
    notify(res, { kind: "db-error", text: err.message, sql: db.log });
  }
  res.redirect(`/events/${id}`);
});
