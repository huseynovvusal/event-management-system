-- 10_indexes.sql : the 8 indexes of the report (section 13.1)

CREATE INDEX idx_tickets_ticket_type_id   ON tickets (ticket_type_id);
CREATE INDEX idx_tickets_booking_id       ON tickets (booking_id);
CREATE INDEX idx_bookings_user_id         ON bookings (user_id);
CREATE INDEX idx_events_venue_start       ON events (venue_id, start_time);
CREATE INDEX idx_events_start_time        ON events (start_time);
CREATE INDEX idx_ticket_types_event_id    ON ticket_types (event_id);
CREATE INDEX idx_sessions_event_id        ON sessions (event_id);
CREATE INDEX idx_session_speakers_speaker ON session_speakers (speaker_id);

ANALYZE;
