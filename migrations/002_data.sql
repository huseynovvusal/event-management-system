-- 02_data.sql : deterministic test data (about 1.3 million rows), report section 9.2
-- generate_series() makes the rows, random() picks names, prices and dates,
-- setseed(0.42) makes every run produce exactly the same data.
-- The data describes the system at 30 November 2026, 00:00 (Baku time):
-- events before it are completed, and no booking is made after it.
-- Runs on empty tables, before the triggers and indexes (same order as the report).

SELECT setseed(0.42);

-- ------------------------------------------------------------------
-- categories (10) and venues (40 in 9 cities)
-- ------------------------------------------------------------------
INSERT INTO categories (category_id, name) VALUES
    (1, 'Conference'), (2, 'Workshop'), (3, 'Seminar'), (4, 'Meetup'), (5, 'Hackathon'),
    (6, 'Exhibition'), (7, 'Festival'), (8, 'Concert'), (9, 'Theatre'), (10, 'Sports');

INSERT INTO venues (venue_id, name, city, capacity) VALUES
    ( 1, 'Grand Ballroom 1',       'Baku',         450),
    ( 2, 'Grand Ballroom 2',       'Baku',        1200),
    ( 3, 'Tech Park Auditorium 1', 'Baku',        1200),
    ( 4, 'Congress Hall 1',        'Baku',         400),
    ( 5, 'Congress Hall 2',        'Baku',         350),
    ( 6, 'Open Air Stage 1',       'Baku',         400),
    ( 7, 'Open Air Stage 2',       'Baku',         800),
    ( 8, 'Innovation Center',      'Baku',         150),
    ( 9, 'Startup Lounge',         'Baku',          80),
    (10, 'Library Hall',           'Baku',         120),
    (11, 'Tech Park Auditorium 2', 'Baku',         300),
    (12, 'Jazz Club',              'Baku',         100),
    (13, 'Sports Arena',           'Baku',        1000),
    (14, 'Culture Center',         'Baku',         500),
    (15, 'City Hall',              'Ganja',        250),
    (16, 'Culture Center',         'Ganja',        350),
    (17, 'Sports Arena',           'Ganja',        900),
    (18, 'Youth House',            'Ganja',        120),
    (19, 'Expo Center',            'Ganja',        600),
    (20, 'Culture Center',         'Sumgait',      300),
    (21, 'Sports Arena',           'Sumgait',      700),
    (22, 'Business Center',        'Sumgait',      150),
    (23, 'Youth House',            'Sumgait',      100),
    (24, 'Culture Center',         'Shaki',        250),
    (25, 'Caravanserai Hall',      'Shaki',        180),
    (26, 'City Hall',              'Shaki',        150),
    (27, 'Culture Center',         'Shusha',       300),
    (28, 'Open Air Stage',         'Shusha',      1000),
    (29, 'Congress Hall',          'Shusha',       400),
    (30, 'Culture Center',         'Nakhchivan',   250),
    (31, 'City Hall',              'Nakhchivan',   180),
    (32, 'Sports Arena',           'Nakhchivan',   800),
    (33, 'Culture Center',         'Lankaran',     220),
    (34, 'City Hall',              'Lankaran',     160),
    (35, 'Youth House',            'Lankaran',      90),
    (36, 'Culture Center',         'Mingachevir',  260),
    (37, 'Sports Arena',           'Mingachevir',  700),
    (38, 'Youth House',            'Mingachevir',  110),
    (39, 'Congress Hall',          'Gabala',       500),
    (40, 'Open Air Stage',         'Gabala',      1200);

-- ------------------------------------------------------------------
-- users (20,000), organizers (users 1-300), speakers (users 251-1,050)
-- ------------------------------------------------------------------
INSERT INTO users (user_id, full_name, email, phone)
WITH u AS MATERIALIZED (
    SELECT g                               AS user_id,
           random() < 0.5                  AS female,
           1 + floor(random() * 20)::int   AS fi,
           1 + floor(random() * 20)::int   AS si,
           random()                        AS r_phone,
           1 + floor(random() * 5)::int    AS op,
           lpad(floor(random() * 10000000)::int::text, 7, '0') AS num
    FROM generate_series(1, 20000) g
), n AS (
    SELECT user_id, r_phone, op, num,
           CASE WHEN female
                THEN (ARRAY['Lala','Aynur','Konul','Fidan','Leyla','Nigar','Sevinj','Gunel','Aysel','Narmin',
                            'Sabina','Gulnar','Zahra','Nargiz','Shahla','Ulviyya','Aytan','Laman','Jamila','Sevda'])[fi]
                ELSE (ARRAY['Ali','Emin','Farid','Rashad','Nijat','Elvin','Tural','Orkhan','Kamran','Murad',
                            'Samir','Ilkin','Vugar','Anar','Rauf','Javid','Elchin','Ramin','Togrul','Huseyn'])[fi]
           END AS first_name,
           (ARRAY['Babayev','Valiyev','Ahmadov','Jafarov','Ismayilov','Hasanov','Mustafayev','Aliyev','Mammadov','Huseynov',
                  'Guliyev','Rzayev','Karimov','Abbasov','Salimov','Nasirov','Gasimov','Orujov','Ibrahimov','Suleymanov'])[si]
               || CASE WHEN female THEN 'a' ELSE '' END AS last_name
    FROM u
)
SELECT user_id,
       first_name || ' ' || last_name,
       lower(first_name) || '.' || lower(last_name) || user_id || '@mail.az',
       CASE WHEN r_phone < 0.05 THEN NULL
            ELSE '+994 ' || (ARRAY['50','51','55','70','77'])[op] || ' '
                 || substr(num, 1, 3) || ' ' || substr(num, 4, 2) || ' ' || substr(num, 6, 2)
       END
FROM n;

INSERT INTO organizers (user_id, organization_name)
SELECT g,
       (ARRAY['Young Engineers Union','Flame Events','Baku Tech Hub','Code Academy Baku',
              'Caspian Events Group','Silk Road Productions','Green Planet Society','Shusha Arts Foundation',
              'Ganja Youth Center','Startup Azerbaijan','Digital Baku Club','Nakhchivan Culture Office',
              'Event Masters','Oil Academy Alumni','Science Without Borders','Karabakh Music House'])
       [1 + floor(random() * 16)::int]
FROM generate_series(1, 300) g;

INSERT INTO speakers (user_id, bio, expertise)
WITH s AS MATERIALIZED (
    SELECT g AS user_id,
           (ARRAY['Data Science','Cybersecurity','Fintech','Robotics','Artificial Intelligence','Cloud Computing',
                  'Renewable Energy','Blockchain','UX Design','Digital Marketing','Corporate Law','Public Health',
                  'Music Production','Sports Science','Entrepreneurship','Education'])
           [1 + floor(random() * 16)::int] AS expertise,
           3 + floor(random() * 20)::int AS years
    FROM generate_series(251, 1050) g
)
SELECT s.user_id,
       u.full_name || ' works in ' || s.expertise || ' and has ' || s.years
           || ' years of experience as a trainer and speaker.',
       s.expertise
FROM s JOIN users u ON u.user_id = s.user_id;

-- ------------------------------------------------------------------
-- events (3,000, January 2025 to June 2027)
-- event g goes to venue ((g-1) % 40) + 1, and every venue gets an event
-- every 12 days, so two events never use the same venue at the same time
-- ------------------------------------------------------------------
CREATE TEMP TABLE ev ON COMMIT DROP AS
WITH g AS MATERIALIZED (
    SELECT g                               AS event_id,
           ((g - 1) % 40) + 1              AS venue_id,
           (g - 1) / 40                    AS k,
           1 + floor(random() * 10)::int   AS category_id,
           1 + floor(random() * 300)::int  AS organizer_id,
           1 + floor(random() * 8)::int    AS prefix_i,
           1 + floor(random() * 6)::int    AS topic_i,
           random() AS r_hour, random() AS r_min, random() AS r_dur, random() AS r_status
    FROM generate_series(1, 3000) g
)
SELECT event_id, venue_id, category_id, organizer_id, prefix_i, topic_i, r_status,
       DATE '2025-01-01' + (k * 12 + (venue_id - 1) % 12)
           + make_interval(hours => CASE WHEN category_id IN (8, 9)      -- concerts, theatre: evening
                                         THEN 18 + floor(r_hour * 3)::int
                                         ELSE 9 + floor(r_hour * 9)::int END,
                           mins  => CASE WHEN r_min < 0.5 THEN 0 ELSE 30 END) AS start_time,
       CASE category_id
            WHEN 1  THEN 6 + floor(r_dur * 3)::int     -- Conference
            WHEN 2  THEN 3 + floor(r_dur * 3)::int     -- Workshop
            WHEN 3  THEN 2 + floor(r_dur * 3)::int     -- Seminar
            WHEN 4  THEN 2 + floor(r_dur * 2)::int     -- Meetup
            WHEN 5  THEN 24                            -- Hackathon
            WHEN 6  THEN 6 + floor(r_dur * 4)::int     -- Exhibition
            WHEN 7  THEN 6 + floor(r_dur * 5)::int     -- Festival
            WHEN 8  THEN 2 + floor(r_dur * 2)::int     -- Concert
            WHEN 9  THEN 2 + floor(r_dur * 2)::int     -- Theatre
            ELSE         2 + floor(r_dur * 4)::int     -- Sports
       END AS dur_hours
FROM g;

INSERT INTO events (event_id, organizer_id, venue_id, category_id, title, start_time, end_time, status)
SELECT e.event_id, e.organizer_id, e.venue_id, e.category_id,
       (ARRAY['Digital','Smart','Open','Young','Future','Silk Road','Caspian','Green'])[e.prefix_i] || ' ' ||
       (ARRAY[
           ['Energy','AI','Fintech','Cloud','Data','Cybersecurity'],
           ['Python','Docker','Public Speaking','UX Design','Photography','Excel'],
           ['Law','Leadership','Research','Marketing','Finance','Career'],
           ['Founders','Product','Developers','Designers','Startup','Gamers'],
           ['Blockchain','Smart City','Health Tech','AI','Climate','Fintech'],
           ['Robotics','Art','Auto','Book','Photo','Tech'],
           ['Film','Food','Kids','Music','Tea','Pomegranate'],
           ['Pop','Indie','Jazz','Mugham','Rock','Symphony'],
           ['Ballet Night','Opera Evening','Comedy Night','Drama Premiere','Puppet Show','Musical Evening'],
           ['Chess Open','Marathon','Football Cup','Tennis Open','Wrestling Cup','Volleyball Cup']
       ])[e.category_id][e.topic_i] ||
       CASE WHEN e.category_id IN (9, 10) THEN '' ELSE ' ' || c.name END ||
       ' ' || extract(year FROM e.start_time)::int,
       e.start_time,
       e.start_time + make_interval(hours => e.dur_hours),
       CASE WHEN e.r_status < 0.015 THEN 'cancelled'
            WHEN e.start_time < TIMESTAMP '2026-11-30 00:00:00' THEN 'completed'
            WHEN e.r_status > 0.985
             AND e.start_time > TIMESTAMP '2026-11-30 00:00:00' + interval '120 days' THEN 'draft'
            ELSE 'scheduled'
       END
FROM ev e
JOIN categories c ON c.category_id = e.category_id
ORDER BY e.event_id;

-- ------------------------------------------------------------------
-- sessions (2 to 5 per conference-like event) and their speakers (1 to 3)
-- ------------------------------------------------------------------
INSERT INTO sessions (session_id, event_id, title, start_time, end_time)
WITH s AS MATERIALIZED (
    SELECT event_id, start_time, dur_hours, 2 + floor(random() * 4)::int AS n
    FROM ev
    WHERE category_id IN (1, 2, 3, 4, 5)   -- Conference, Workshop, Seminar, Meetup, Hackathon
)
SELECT row_number() OVER (ORDER BY s.event_id, i),
       s.event_id,
       CASE WHEN i = 1 THEN 'Opening Keynote'
            WHEN i = s.n AND s.n >= 4 THEN 'Closing Remarks'
            ELSE (ARRAY['Panel Discussion','Hands-on Lab','Lightning Talks',
                        'Case Study','Q&A Session','Fireside Chat'])[((s.event_id + i) % 6) + 1]
       END,
       s.start_time + (i - 1) * (s.dur_hours * interval '1 hour') / s.n,
       s.start_time + i       * (s.dur_hours * interval '1 hour') / s.n
FROM s, generate_series(1, s.n) i;

INSERT INTO session_speakers (session_id, speaker_id)
WITH s AS MATERIALIZED (
    SELECT session_id, 1 + floor(random() * 3)::int AS n FROM sessions
)
SELECT s.session_id, 251 + floor(random() * 800)::int
FROM s, generate_series(1, s.n) j
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------------
-- ticket types: Standard for every event, VIP and Student for about half
-- of the paid events; hackathons are free. Total quantity is 50-90 % of the
-- venue capacity. "sold" = how many tickets of the type are generated.
-- ------------------------------------------------------------------
CREATE TEMP TABLE tt ON COMMIT DROP AS
WITH e AS MATERIALIZED (
    SELECT ev.event_id, ev.category_id, ev.start_time, x.status, v.capacity,
           random() AS r_total, random() AS r_extra, random() AS r_price
    FROM ev
    JOIN events x ON x.event_id = ev.event_id
    JOIN venues v ON v.venue_id = ev.venue_id
), base AS (
    SELECT event_id, start_time, status,
           floor(capacity * (0.5 + 0.4 * r_total))::int AS total,
           (category_id <> 5 AND r_extra < 0.53)       AS has_extra,
           (CASE category_id
                 WHEN 8  THEN 30 + floor(r_price * 51)   -- Concert     30-80
                 WHEN 1  THEN 20 + floor(r_price * 41)   -- Conference  20-60
                 WHEN 9  THEN 20 + floor(r_price * 31)   -- Theatre     20-50
                 WHEN 7  THEN 15 + floor(r_price * 26)   -- Festival    15-40
                 WHEN 2  THEN 15 + floor(r_price * 26)   -- Workshop    15-40
                 WHEN 10 THEN 15 + floor(r_price * 26)   -- Sports      15-40
                 WHEN 3  THEN 10 + floor(r_price * 16)   -- Seminar     10-25
                 WHEN 6  THEN  5 + floor(r_price * 16)   -- Exhibition   5-20
                 WHEN 4  THEN  5 + floor(r_price *  6)   -- Meetup       5-10
                 ELSE 0                                  -- Hackathon: free
            END)::numeric(10,2) AS std_price
    FROM e
), plan AS (
    SELECT b.event_id, b.start_time, b.status, t.ord, t.name, t.price, t.quantity
    FROM base b,
    LATERAL (VALUES
        (1, 'Standard', b.std_price,
            CASE WHEN b.has_extra
                 THEN b.total - greatest(1, round(b.total * 0.1)::int) - greatest(1, round(b.total * 0.2)::int)
                 ELSE b.total END),
        (2, 'VIP',      b.std_price * 3,
            CASE WHEN b.has_extra THEN greatest(1, round(b.total * 0.1)::int) END),
        (3, 'Student',  round(b.std_price / 2, 2),
            CASE WHEN b.has_extra THEN greatest(1, round(b.total * 0.2)::int) END)
    ) AS t(ord, name, price, quantity)
    WHERE t.quantity IS NOT NULL
), numbered AS MATERIALIZED (
    SELECT p.*,
           row_number() OVER (ORDER BY p.event_id, p.ord)::int AS ticket_type_id,
           random() AS r_out, random() AS r_fill
    FROM plan p
)
SELECT ticket_type_id, event_id, name, price::numeric(10,2) AS price, quantity, start_time, status,
       CASE
           WHEN status = 'draft' THEN 0
           WHEN start_time < TIMESTAMP '2026-11-30 00:00:00' THEN                 -- past event
                CASE WHEN r_out < 0.10 THEN quantity                -- sold out
                     ELSE floor(quantity * (0.45 + 0.55 * r_fill))::int END
           ELSE                                                     -- upcoming event
                CASE WHEN start_time < TIMESTAMP '2026-11-30 00:00:00' + interval '120 days'
                      AND r_out < CASE WHEN name = 'VIP' THEN 0.08 ELSE 0.015 END
                     THEN quantity                                  -- already sold out
                     ELSE floor(quantity * (0.15 + 0.70 * r_fill)
                                * greatest(0.1, 1 - extract(epoch FROM start_time - TIMESTAMP '2026-11-30 00:00:00')
                                                    / 86400 / 300))::int
                END
       END AS sold
FROM numbered;

INSERT INTO ticket_types (ticket_type_id, event_id, name, price, quantity)
SELECT ticket_type_id, event_id, name, price, quantity
FROM tt
ORDER BY ticket_type_id;

-- ------------------------------------------------------------------
-- bookings (1 to 3 tickets of one ticket type each), tickets, payments
-- the "sold" tickets of every ticket type are split into bookings, so a
-- ticket type never has more tickets than its quantity
-- ------------------------------------------------------------------
CREATE TEMP TABLE bk_raw ON COMMIT DROP AS
SELECT t.ticket_type_id, g AS seq, random() AS r
FROM tt t, generate_series(1, t.sold) g
WHERE t.sold > 0;

CREATE TEMP TABLE bk ON COMMIT DROP AS
WITH sized AS (
    SELECT ticket_type_id, seq,
           CASE WHEN r < 0.50 THEN 1 WHEN r < 0.87 THEN 2 ELSE 3 END AS size
    FROM bk_raw
), cum AS (
    SELECT ticket_type_id, seq, size,
           SUM(size) OVER (PARTITION BY ticket_type_id ORDER BY seq) AS cum
    FROM sized
), b AS MATERIALIZED (
    SELECT c.ticket_type_id, c.seq,
           LEAST(c.size, t.sold - (c.cum - c.size))::int AS qty,
           t.event_id, t.price, t.start_time, t.status AS event_status,
           (t.sold = t.quantity)                         AS sold_out,
           1 + floor(random() * 17000)::int              AS user_id,   -- users 17,001-20,000 never book
           random() AS r_days, random() AS r_clamp, random() AS r_status,
           random() AS r_method, random() AS r_fail
    FROM cum c
    JOIN tt t ON t.ticket_type_id = c.ticket_type_id
    WHERE c.cum - c.size < t.sold
)
SELECT b.*,
       date_trunc('second',
           CASE WHEN b.start_time - (1 + 89 * b.r_days) * interval '1 day' < TIMESTAMP '2026-11-30 00:00:00'
                THEN b.start_time - (1 + 89 * b.r_days) * interval '1 day'     -- 1 to 90 days before the event
                ELSE TIMESTAMP '2026-11-30 00:00:00' - (0.01 + 80 * b.r_clamp) * interval '1 day'  -- early booking, before that moment
           END) AS booked_at,
       CASE WHEN b.event_status = 'cancelled' THEN 'cancelled'
            WHEN b.sold_out THEN 'confirmed'
            WHEN b.r_status < 0.07 THEN 'cancelled'
            WHEN b.start_time >= TIMESTAMP '2026-11-30 00:00:00' AND b.price > 0 AND b.r_status > 0.996 THEN 'pending'
            ELSE 'confirmed'
       END AS status
FROM b;

CREATE TEMP TABLE bk_final ON COMMIT DROP AS
SELECT row_number() OVER (ORDER BY booked_at, ticket_type_id, seq)::int AS booking_id, bk.*
FROM bk;

INSERT INTO bookings (booking_id, user_id, booked_at, status)
SELECT booking_id, user_id, booked_at, status
FROM bk_final
ORDER BY booking_id;

INSERT INTO tickets (ticket_id, booking_id, ticket_type_id, code)
SELECT row_number() OVER (ORDER BY b.booking_id, i)::int,
       b.booking_id, b.ticket_type_id, 'TK' || b.booking_id || '-' || i
FROM bk_final b, generate_series(1, b.qty) i
ORDER BY 1;

INSERT INTO payments (payment_id, booking_id, amount, method, status)
SELECT row_number() OVER (ORDER BY booking_id)::int,
       booking_id,
       price * qty,
       CASE WHEN r_method < 0.70 THEN 'card'
            WHEN r_method < 0.90 THEN 'cash'
            ELSE 'bank_transfer' END,
       CASE status
            WHEN 'confirmed' THEN 'completed'
            WHEN 'pending'   THEN 'pending'
            ELSE CASE WHEN event_status <> 'cancelled' AND r_fail < 0.15
                      THEN 'failed' ELSE 'refunded' END
       END
FROM bk_final
WHERE price * qty > 0          -- free bookings have no payment
ORDER BY 1;

-- ------------------------------------------------------------------
-- SERIAL sequences continue after the generated IDs
-- ------------------------------------------------------------------
SELECT setval('users_user_id_seq',               (SELECT MAX(user_id)        FROM users));
SELECT setval('venues_venue_id_seq',             (SELECT MAX(venue_id)       FROM venues));
SELECT setval('categories_category_id_seq',      (SELECT MAX(category_id)    FROM categories));
SELECT setval('events_event_id_seq',             (SELECT MAX(event_id)       FROM events));
SELECT setval('sessions_session_id_seq',         (SELECT MAX(session_id)     FROM sessions));
SELECT setval('ticket_types_ticket_type_id_seq', (SELECT MAX(ticket_type_id) FROM ticket_types));
SELECT setval('bookings_booking_id_seq',         (SELECT MAX(booking_id)     FROM bookings));
SELECT setval('tickets_ticket_id_seq',           (SELECT MAX(ticket_id)      FROM tickets));
SELECT setval('payments_payment_id_seq',         (SELECT MAX(payment_id)     FROM payments));


ANALYZE;

-- ------------------------------------------------------------------
-- data quality checks: every count must be 0
-- ------------------------------------------------------------------
SELECT
  (SELECT COUNT(*)
   FROM events a
   JOIN events b ON b.venue_id = a.venue_id AND b.event_id > a.event_id
   WHERE a.status <> 'cancelled' AND b.status <> 'cancelled'
     AND a.start_time < b.end_time AND a.end_time > b.start_time)          AS venue_clashes,
  (SELECT COUNT(*) FROM (
       SELECT tt.ticket_type_id
       FROM ticket_types tt
       JOIN tickets tk ON tk.ticket_type_id = tt.ticket_type_id
       JOIN bookings b ON b.booking_id = tk.booking_id
       WHERE b.status <> 'cancelled'
       GROUP BY tt.ticket_type_id, tt.quantity
       HAVING COUNT(*) > tt.quantity) x)                                    AS oversold_ticket_types,
  (SELECT COUNT(*) FROM (
       SELECT e.event_id
       FROM events e
       JOIN venues v        ON v.venue_id  = e.venue_id
       JOIN ticket_types tt ON tt.event_id = e.event_id
       GROUP BY e.event_id, v.capacity
       HAVING SUM(tt.quantity) > v.capacity) x)                             AS events_over_capacity,
  (SELECT COUNT(*) FROM bookings b
   WHERE NOT EXISTS (SELECT 1 FROM tickets tk WHERE tk.booking_id = b.booking_id)) AS bookings_without_tickets,
  (SELECT COUNT(*) FROM events e
   WHERE NOT EXISTS (SELECT 1 FROM ticket_types tt WHERE tt.event_id = e.event_id)) AS events_without_ticket_types,
  (SELECT COUNT(*)
   FROM payments p
   JOIN (SELECT tk.booking_id, SUM(tt.price) AS total
         FROM tickets tk
         JOIN ticket_types tt ON tt.ticket_type_id = tk.ticket_type_id
         GROUP BY tk.booking_id) s ON s.booking_id = p.booking_id
   WHERE p.amount <> s.total)                                               AS wrong_payment_amounts;
