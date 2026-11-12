-- 04_functions.sql : the 3 functions of the report (section 11.2)

-- Function 1 (copied from the report)
CREATE OR REPLACE FUNCTION fn_remaining_seats(p_ticket_type_id INT)
RETURNS INT
LANGUAGE plpgsql
AS $$
DECLARE
    v_quantity INT;
    v_sold     INT;
BEGIN
    SELECT quantity INTO v_quantity
    FROM ticket_types
    WHERE ticket_type_id = p_ticket_type_id;

    IF v_quantity IS NULL THEN
        RAISE EXCEPTION 'Ticket type % does not exist', p_ticket_type_id;
    END IF;

    SELECT COUNT(*) INTO v_sold
    FROM tickets tk
    JOIN bookings b ON b.booking_id = tk.booking_id
    WHERE tk.ticket_type_id = p_ticket_type_id
      AND b.status <> 'cancelled';

    RETURN v_quantity - v_sold;
END;
$$;

-- Function 2 (copied from the report)
CREATE OR REPLACE FUNCTION fn_event_revenue(p_event_id INT)
RETURNS NUMERIC(12,2) LANGUAGE sql AS $$
    SELECT COALESCE(SUM(tt.price), 0)
    FROM tickets tk
    JOIN ticket_types tt ON tt.ticket_type_id = tk.ticket_type_id
    JOIN bookings b      ON b.booking_id      = tk.booking_id
    WHERE tt.event_id = p_event_id AND b.status = 'confirmed';
$$;

-- Function 3: signature copied from the report, body written from its description
-- (scheduled events of p_city in the next p_days days, seats_left = SUM(fn_remaining_seats))
CREATE OR REPLACE FUNCTION fn_upcoming_events(
    p_city VARCHAR,
    p_days INT DEFAULT 30)
RETURNS TABLE (event_id INT, title VARCHAR, venue VARCHAR,
               start_time TIMESTAMP, seats_left BIGINT)
LANGUAGE sql AS $$
    SELECT e.event_id, e.title, v.name, e.start_time,
           SUM(fn_remaining_seats(tt.ticket_type_id))::BIGINT
    FROM events e
    JOIN venues v        ON v.venue_id  = e.venue_id
    JOIN ticket_types tt ON tt.event_id = e.event_id
    WHERE v.city = p_city
      AND e.status = 'scheduled'
      AND e.start_time >= CURRENT_DATE
      AND e.start_time <  CURRENT_DATE + p_days
    GROUP BY e.event_id, e.title, v.name, e.start_time
    ORDER BY e.start_time;
$$;
