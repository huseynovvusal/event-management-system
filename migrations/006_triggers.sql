-- 06_triggers.sql : the 4 triggers of the report (section 11.4)

-- Trigger 1 (copied from the report)
CREATE OR REPLACE FUNCTION trg_fn_prevent_overbooking()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF fn_remaining_seats(NEW.ticket_type_id) <= 0 THEN
        RAISE EXCEPTION 'Ticket type % is sold out', NEW.ticket_type_id;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_tickets_prevent_overbooking
BEFORE INSERT ON tickets
FOR EACH ROW
EXECUTE FUNCTION trg_fn_prevent_overbooking();

-- Trigger 2 (copied from the report)
CREATE OR REPLACE FUNCTION trg_fn_check_venue_clash()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_clash VARCHAR(150);
BEGIN
    IF NEW.status = 'cancelled' THEN
        RETURN NEW;
    END IF;

    SELECT title INTO v_clash
    FROM events
    WHERE venue_id = NEW.venue_id
      AND event_id <> NEW.event_id
      AND status <> 'cancelled'
      AND NEW.start_time < end_time
      AND NEW.end_time   > start_time
    LIMIT 1;

    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Venue % is already booked for "%" at this time',
                        NEW.venue_id, v_clash;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_events_venue_clash
BEFORE INSERT OR UPDATE ON events
FOR EACH ROW
EXECUTE FUNCTION trg_fn_check_venue_clash();

-- Trigger 3 (the core is copied from the report, the rest written around it)
CREATE OR REPLACE FUNCTION trg_fn_check_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_total    INT;
    v_capacity INT;
BEGIN
    SELECT v.capacity INTO v_capacity
    FROM events e
    JOIN venues v ON v.venue_id = e.venue_id
    WHERE e.event_id = NEW.event_id;

    SELECT COALESCE(SUM(quantity), 0) + NEW.quantity INTO v_total
    FROM ticket_types
    WHERE event_id = NEW.event_id
      AND ticket_type_id <> NEW.ticket_type_id;

    IF v_total > v_capacity THEN
        RAISE EXCEPTION 'Ticket quantity % exceeds venue capacity %',
                        v_total, v_capacity;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_ticket_types_capacity
BEFORE INSERT OR UPDATE ON ticket_types
FOR EACH ROW
EXECUTE FUNCTION trg_fn_check_capacity();

-- Trigger 4 (copied from the report)
CREATE OR REPLACE FUNCTION trg_fn_sync_booking_status()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    UPDATE bookings
    SET status = CASE NEW.status WHEN 'completed' THEN 'confirmed'
                                 WHEN 'pending'   THEN 'pending'
                                 ELSE 'cancelled' END
    WHERE booking_id = NEW.booking_id;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_payments_sync_booking
AFTER INSERT OR UPDATE ON payments
FOR EACH ROW EXECUTE FUNCTION trg_fn_sync_booking_status();
