import { Router } from "express";
import { Db } from "../db";
import { amount, bar, html, int, money, month, render } from "../html";

export const reports = Router();

// The report's queries Q6, Q7, Q14 and Q9, as written in section 10
reports.get("/reports", async (req, res) => {
  const db = new Db();
  const [[total], categories, months, soldOut] = await Promise.all([
    db.query(`
      SELECT COUNT(*)                     AS tickets_sold,
             COUNT(DISTINCT b.booking_id) AS bookings,
             SUM(tt.price)                AS total_revenue,
             ROUND(AVG(tt.price), 2)      AS avg_ticket_price,
             MAX(tt.price)                AS most_expensive_ticket
      FROM tickets tk
      JOIN ticket_types tt ON tt.ticket_type_id = tk.ticket_type_id
      JOIN bookings b      ON b.booking_id      = tk.booking_id
      WHERE b.status = 'confirmed'`),

    db.query<{ category: string; tickets_sold: number; revenue: number }>(`
      SELECT c.name AS category, COUNT(*) AS tickets_sold, SUM(tt.price) AS revenue
      FROM tickets tk
      JOIN bookings b      ON b.booking_id      = tk.booking_id
      JOIN ticket_types tt ON tt.ticket_type_id = tk.ticket_type_id
      JOIN events e        ON e.event_id        = tt.event_id
      JOIN categories c    ON c.category_id     = e.category_id
      WHERE b.status = 'confirmed'
      GROUP BY c.name
      ORDER BY revenue DESC`),

    db.query<{ month: string; tickets: number; running_total: number }>(`
      WITH monthly AS (
          SELECT to_char(b.booked_at, 'YYYY-MM') AS month,
                 COUNT(*) AS tickets
          FROM tickets tk
          JOIN bookings b ON b.booking_id = tk.booking_id
          WHERE b.status = 'confirmed'
            AND b.booked_at >= DATE '2026-01-01'
            AND b.booked_at < DATE '2027-01-01'
          GROUP BY to_char(b.booked_at, 'YYYY-MM')
      )
      SELECT month, tickets,
             SUM(tickets) OVER (ORDER BY month) AS running_total
      FROM monthly
      ORDER BY month`),

    db.query<{ event_id: number; title: string; ticket_type_id: number; ticket_type: string; quantity: number; sold: number }>(`
      SELECT e.event_id, e.title, tt.ticket_type_id, tt.name AS ticket_type, tt.quantity, COUNT(*) AS sold
      FROM ticket_types tt
      JOIN events e   ON e.event_id   = tt.event_id
      JOIN tickets tk ON tk.ticket_type_id = tt.ticket_type_id
      JOIN bookings b ON b.booking_id = tk.booking_id
      WHERE e.status = 'scheduled'
        AND b.status <> 'cancelled'
      GROUP BY e.event_id, tt.ticket_type_id
      HAVING COUNT(*) = tt.quantity
      ORDER BY e.start_time, e.title, tt.name
      LIMIT 10`),
  ]);

  const maxRevenue = Math.max(0, ...categories.map((c) => c.revenue));
  const maxTickets = Math.max(0, ...months.map((m) => m.tickets));

  render(res, {
    title: "Reports",
    nav: "reports",
    sql: db.log,
    body: html`
      <h1>Reports</h1>
      <p class="lead">The queries of section 10, run live on the current data. Only tickets of confirmed bookings count as sold.</p>

      <h2>All sales <span class="tag">Q6</span></h2>
      <dl class="stats">
        <div><dt>Tickets sold</dt><dd>${int(total.tickets_sold)}</dd></div>
        <div><dt>Bookings</dt><dd>${int(total.bookings)}</dd></div>
        <div><dt>Revenue</dt><dd>${amount(total.total_revenue ?? 0)} <small>AZN</small></dd></div>
        <div><dt>Average ticket</dt><dd>${amount(total.avg_ticket_price ?? 0)} <small>AZN</small></dd></div>
        <div><dt>Most expensive ticket</dt><dd>${amount(total.most_expensive_ticket ?? 0)} <small>AZN</small></dd></div>
      </dl>

      <h2>Revenue by category <span class="tag">Q7</span></h2>
      <div class="scroll">
        <table class="report">
          <thead><tr><th>Category</th><th class="bar-cell"><span class="sr-only">Revenue bar</span></th><th class="num">Tickets sold</th><th class="num">Revenue (AZN)</th></tr></thead>
          <tbody>
            ${categories.map(
              (c) => html`
            <tr>
              <td>${c.category}</td>
              <td class="bar-cell">${bar(c.revenue, maxRevenue, `${c.category}: ${money(c.revenue)}`)}</td>
              <td class="num">${int(c.tickets_sold)}</td>
              <td class="num">${amount(c.revenue)}</td>
            </tr>`,
            )}
          </tbody>
        </table>
      </div>

      <h2>Tickets sold per month in 2026 <span class="tag">Q14</span></h2>
      <div class="scroll">
        <table class="report">
          <thead><tr><th>Month</th><th class="bar-cell"><span class="sr-only">Tickets bar</span></th><th class="num">Tickets</th><th class="num">Running total</th></tr></thead>
          <tbody>
            ${months.map(
              (m) => html`
            <tr>
              <td class="nowrap">${month(m.month)}</td>
              <td class="bar-cell">${bar(m.tickets, maxTickets, `${month(m.month)}: ${int(m.tickets)} tickets`)}</td>
              <td class="num">${int(m.tickets)}</td>
              <td class="num">${int(m.running_total)}</td>
            </tr>`,
            )}
          </tbody>
        </table>
      </div>

      <h2>Sold-out ticket types of scheduled events <span class="tag">Q9</span></h2>
      ${soldOut.length === 0
        ? html`<p class="empty">No sold-out ticket types right now.</p>`
        : html`
      <div class="scroll">
        <table>
          <thead><tr><th>Event</th><th>Ticket type</th><th class="num">Quantity</th><th class="num">Sold</th></tr></thead>
          <tbody>
            ${soldOut.map(
              (s) => html`
            <tr>
              <td><a href="/events/${s.event_id}">${s.title}</a><div class="muted">#${s.event_id}</div></td>
              <td>${s.ticket_type}<div class="muted">#${s.ticket_type_id}</div></td>
              <td class="num">${int(s.quantity)}</td>
              <td class="num">${int(s.sold)}</td>
            </tr>`,
            )}
          </tbody>
        </table>
      </div>
      <p class="hint">Try to book one of these: <code>sp_book_tickets</code> answers "Only 0 seat(s) left".</p>`}`,
  });
});
