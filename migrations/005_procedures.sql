-- 05_procedures.sql : the 3 procedures of the report (section 11.3)

-- Procedure 1 (copied from the report)
CREATE OR REPLACE PROCEDURE sp_book_tickets(
    p_user_id        INT,
    p_ticket_type_id INT,
    p_quantity       INT,
    p_method         VARCHAR,
    INOUT p_booking_id INT DEFAULT NULL)
LANGUAGE plpgsql
AS $$
DECLARE
    v_price  NUMERIC(10,2);
    v_status VARCHAR(20);
    v_left   INT;
BEGIN
    IF p_quantity NOT BETWEEN 1 AND 10 THEN
        RAISE EXCEPTION 'You can book between 1 and 10 tickets, not %', p_quantity;
    END IF;

    -- read the ticket price and the event status
    SELECT tt.price, e.status INTO v_price, v_status
    FROM ticket_types tt
    JOIN events e ON e.event_id = tt.event_id
    WHERE tt.ticket_type_id = p_ticket_type_id;

    IF v_price IS NULL THEN
        RAISE EXCEPTION 'Ticket type % does not exist', p_ticket_type_id;
    END IF;
    IF v_status <> 'scheduled' THEN
        RAISE EXCEPTION 'Event is %, tickets cannot be booked', v_status;
    END IF;

    v_left := fn_remaining_seats(p_ticket_type_id);
    IF v_left < p_quantity THEN
        RAISE EXCEPTION 'Only % seat(s) left, % requested', v_left, p_quantity;
    END IF;

    INSERT INTO bookings (user_id, status)
    VALUES (p_user_id, 'pending');

    -- the ID that SERIAL has just generated (like LAST_INSERT_ID() in MySQL)
    p_booking_id := currval('bookings_booking_id_seq');

    FOR i IN 1..p_quantity LOOP
        INSERT INTO tickets (booking_id, ticket_type_id, code)
        VALUES (p_booking_id, p_ticket_type_id, 'BK' || p_booking_id || '-' || i);
    END LOOP;

    IF v_price * p_quantity > 0 THEN
        -- the payment gateway approved the payment;
        -- trigger trg_payments_sync_booking confirms the booking
        INSERT INTO payments (booking_id, amount, method, status)
        VALUES (p_booking_id, v_price * p_quantity, p_method, 'completed');
    ELSE
        -- free tickets need no payment
        UPDATE bookings SET status = 'confirmed' WHERE booking_id = p_booking_id;
    END IF;
END;
$$;

-- Procedure 2 (written from the description): cancel a booking that exists,
-- is not cancelled yet and whose event has not started; refund its completed payment
CREATE OR REPLACE PROCEDURE sp_cancel_booking(p_booking_id INT)
LANGUAGE plpgsql
AS $$
DECLARE
    v_status VARCHAR(20);
    v_start  TIMESTAMP;
BEGIN
    SELECT status INTO v_status
    FROM bookings
    WHERE booking_id = p_booking_id;

    IF v_status IS NULL THEN
        RAISE EXCEPTION 'Booking % does not exist', p_booking_id;
    END IF;
    IF v_status = 'cancelled' THEN
        RAISE EXCEPTION 'Booking % is already cancelled', p_booking_id;
    END IF;

    SELECT MIN(e.start_time) INTO v_start
    FROM tickets tk
    JOIN ticket_types tt ON tt.ticket_type_id = tk.ticket_type_id
    JOIN events e        ON e.event_id        = tt.event_id
    WHERE tk.booking_id = p_booking_id;

    IF v_start <= LOCALTIMESTAMP THEN
        RAISE EXCEPTION 'The event has already started, booking % cannot be cancelled', p_booking_id;
    END IF;

    UPDATE bookings SET status = 'cancelled' WHERE booking_id = p_booking_id;
    UPDATE payments SET status = 'refunded'
    WHERE booking_id = p_booking_id AND status = 'completed';
END;
$$;

-- Procedure 3 (written from the description): cancel an event, all its bookings
-- and refund all completed payments in one call
CREATE OR REPLACE PROCEDURE sp_cancel_event(p_event_id INT)
LANGUAGE plpgsql
AS $$
DECLARE
    v_status VARCHAR(20);
BEGIN
    SELECT status INTO v_status
    FROM events
    WHERE event_id = p_event_id;

    IF v_status IS NULL THEN
        RAISE EXCEPTION 'Event % does not exist', p_event_id;
    END IF;
    IF v_status IN ('cancelled', 'completed') THEN
        RAISE EXCEPTION 'Event % is already %', p_event_id, v_status;
    END IF;

    UPDATE events SET status = 'cancelled' WHERE event_id = p_event_id;

    UPDATE payments SET status = 'refunded'
    WHERE status = 'completed'
      AND booking_id IN (SELECT tk.booking_id
                         FROM tickets tk
                         JOIN ticket_types tt ON tt.ticket_type_id = tk.ticket_type_id
                         WHERE tt.event_id = p_event_id);

    UPDATE bookings SET status = 'cancelled'
    WHERE status <> 'cancelled'
      AND booking_id IN (SELECT tk.booking_id
                         FROM tickets tk
                         JOIN ticket_types tt ON tt.ticket_type_id = tk.ticket_type_id
                         WHERE tt.event_id = p_event_id);
END;
$$;
