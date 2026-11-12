-- 03_views.sql : the 3 views of the report (section 11.1)

-- View 1 (copied from the report)
CREATE OR REPLACE VIEW v_event_overview AS
SELECT e.event_id, e.title,
       c.name AS category, v.name AS venue, v.city,
       e.start_time, e.status,
       cap.total_seats,
       COALESCE(s.tickets_sold, 0) AS tickets_sold,
       cap.total_seats - COALESCE(s.tickets_sold, 0) AS seats_left,
       COALESCE(s.revenue, 0) AS revenue
FROM events e
JOIN categories c ON c.category_id = e.category_id
JOIN venues v     ON v.venue_id     = e.venue_id
JOIN (SELECT event_id, SUM(quantity) AS total_seats
      FROM ticket_types
      GROUP BY event_id) cap ON cap.event_id = e.event_id
LEFT JOIN (SELECT tt.event_id,
                  COUNT(*) AS tickets_sold,
                  SUM(CASE WHEN b.status = 'confirmed'
                           THEN tt.price ELSE 0 END) AS revenue
           FROM tickets tk
           JOIN ticket_types tt ON tt.ticket_type_id = tk.ticket_type_id
           JOIN bookings b       ON b.booking_id      = tk.booking_id
           WHERE b.status <> 'cancelled'
           GROUP BY tt.event_id) s ON s.event_id = e.event_id;

-- View 2: the "My tickets" page (reconstructed from the description and the result table)
CREATE OR REPLACE VIEW v_user_booking_history AS
SELECT b.user_id,
       b.booking_id,
       e.title                              AS event_title,
       COUNT(tk.ticket_id)                  AS tickets,
       SUM(tt.price)                        AS total_price,
       b.status                             AS booking_status,
       COALESCE(p.status, 'not required')   AS payment_status
FROM bookings b
JOIN tickets tk      ON tk.booking_id     = b.booking_id
JOIN ticket_types tt ON tt.ticket_type_id = tk.ticket_type_id
JOIN events e        ON e.event_id        = tt.event_id
LEFT JOIN payments p ON p.booking_id      = b.booking_id
GROUP BY b.user_id, b.booking_id, e.event_id, e.title, b.status, p.status;

-- View 3: the schedule of a speaker, cancelled events filtered out (reconstructed)
CREATE OR REPLACE VIEW v_speaker_schedule AS
SELECT ss.speaker_id,
       u.full_name  AS speaker,
       e.title      AS event_title,
       s.title      AS session_title,
       s.start_time,
       v.name       AS venue
FROM session_speakers ss
JOIN users u    ON u.user_id    = ss.speaker_id
JOIN sessions s ON s.session_id = ss.session_id
JOIN events e   ON e.event_id   = s.event_id
JOIN venues v   ON v.venue_id   = e.venue_id
WHERE e.status <> 'cancelled';
