import { Router } from "express";
import { Db, isDbError } from "../db";
import { badge, chooseUserFirst, day, html, int, meter, money, notify, render } from "../html";

export const tickets = Router();

interface BookingRow {
  booking_id: number;
  event_title: string;
  tickets: number;
  total_price: number;
  booking_status: string;
  payment_status: string;
}

interface OrganizedRow {
  event_id: number;
  title: string;
  start_time: string;
  status: string;
  total_seats: number;
  tickets_sold: number;
  revenue: number;
}

// "My tickets": the view v_user_booking_history (report, section 11.1)
tickets.get("/tickets", async (req, res) => {
  const user = res.locals.user;
  if (!user) {
    return chooseUserFirst(res, "My tickets", "tickets", "Choose the user you act as to see their bookings.");
  }

  const db = new Db();
  const bookings = await db.query<BookingRow>(
    `
    SELECT booking_id, event_title, tickets, total_price, booking_status, payment_status
    FROM v_user_booking_history
    WHERE user_id = $1
    ORDER BY booking_id DESC`,
    [user.id],
  );

  // An organizer also follows the sales of their own events
  const organized = user.isOrganizer
    ? await db.query<OrganizedRow>(
        `
    SELECT v.event_id, v.title, v.start_time, v.status, v.total_seats, v.tickets_sold, v.revenue
    FROM v_event_overview v
    JOIN events e ON e.event_id = v.event_id
    WHERE e.organizer_id = $1
    ORDER BY v.start_time DESC`,
        [user.id],
      )
    : [];

  const roles = [
    user.isOrganizer && `organizer${user.organization ? ` (${user.organization})` : ""}`,
    user.isSpeaker && "speaker",
  ].filter(Boolean);

  render(res, {
    title: "My tickets",
    nav: "tickets",
    sql: db.log,
    body: html`
      <h1>My tickets</h1>
      <p class="lead">${user.name} (#${user.id}) · ${roles.length > 0 ? roles.join(", ") : "attendee"}. Cancel runs <code>CALL sp_cancel_booking(booking_id)</code>, which refuses events that have already started.</p>

      ${bookings.length === 0
        ? html`<p class="empty">No bookings yet. Pick an event on the <a href="/events">Events</a> page and book a ticket.</p>`
        : html`
      <div class="scroll">
        <table>
          <thead>
            <tr><th>Booking</th><th>Event</th><th class="num">Tickets</th><th class="num">Total</th><th>Booking</th><th>Payment</th><th></th></tr>
          </thead>
          <tbody>
            ${bookings.map(
              (b) => html`
            <tr>
              <td class="nowrap">#${b.booking_id}</td>
              <td>${b.event_title}</td>
              <td class="num">${int(b.tickets)}</td>
              <td class="num">${money(b.total_price)}</td>
              <td>${badge(b.booking_status)}</td>
              <td>${badge(b.payment_status, "payment")}</td>
              <td class="actions-cell">
                ${b.booking_status !== "cancelled" &&
                html`<form method="post" action="/bookings/${b.booking_id}/cancel"
                      onsubmit="return confirm('Cancel booking #${b.booking_id}?')">
                  <button type="submit" class="small secondary">Cancel</button>
                </form>`}
              </td>
            </tr>`,
            )}
          </tbody>
        </table>
      </div>`}

      ${user.isOrganizer &&
      html`
      <h2>Events I organize</h2>
      ${organized.length === 0
        ? html`<p class="empty">No events yet. <a href="/events/new">Create one</a>.</p>`
        : html`
      <div class="scroll">
        <table>
          <thead><tr><th>Date</th><th>Event</th><th>Status</th><th class="num">Sold</th><th><span class="sr-only">Sold share</span></th><th class="num">Revenue</th></tr></thead>
          <tbody>
            ${organized.map(
              (e) => html`
            <tr>
              <td class="nowrap">${day(e.start_time)}</td>
              <td><a href="/events/${e.event_id}">${e.title}</a></td>
              <td>${badge(e.status, "event")}</td>
              <td class="num">${int(e.tickets_sold)} <span class="muted">/ ${int(e.total_seats)}</span></td>
              <td>${meter(e.tickets_sold, e.total_seats)}</td>
              <td class="num">${money(e.revenue)}</td>
            </tr>`,
            )}
          </tbody>
        </table>
      </div>`}`}`,
  });
});

tickets.post("/bookings/:id/cancel", async (req, res, next) => {
  const id = req.params.id;
  if (!/^\d+$/.test(id)) return next();

  const db = new Db();
  try {
    await db.query("CALL sp_cancel_booking($1)", [id]);
    const [after] = await db.query(
      `
      SELECT b.status, COALESCE(p.status, 'not required') AS payment_status
      FROM bookings b
      LEFT JOIN payments p ON p.booking_id = b.booking_id
      WHERE b.booking_id = $1`,
      [id],
    );
    notify(res, {
      kind: "ok",
      text: `Booking #${id} is ${after.status}, payment: ${after.payment_status}. Its seats are free again.`,
      sql: db.log,
    });
  } catch (err) {
    if (!isDbError(err)) throw err;
    notify(res, { kind: "db-error", text: err.message, sql: db.log });
  }
  res.redirect("/tickets");
});
