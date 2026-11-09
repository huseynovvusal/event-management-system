-- 01_schema.sql : the 12 tables of the Event Management System (report, sections 6 and 9.1)
-- EVENTS and PAYMENTS are copied from the report; the other tables follow the same pattern.

CREATE TABLE users (
    user_id   SERIAL       PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    email     VARCHAR(100) NOT NULL UNIQUE,
    phone     VARCHAR(20),
    CONSTRAINT chk_users_email
        CHECK (email ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$')
);

CREATE TABLE organizers (
    user_id           INT          PRIMARY KEY REFERENCES users(user_id)
                                   ON DELETE CASCADE,
    organization_name VARCHAR(100) NOT NULL
);

CREATE TABLE speakers (
    user_id   INT          PRIMARY KEY REFERENCES users(user_id)
                           ON DELETE CASCADE,
    bio       TEXT,
    expertise VARCHAR(100)
);

CREATE TABLE venues (
    venue_id SERIAL       PRIMARY KEY,
    name     VARCHAR(100) NOT NULL,
    city     VARCHAR(50)  NOT NULL,
    capacity INT          NOT NULL CHECK (capacity > 0),
    CONSTRAINT uq_venues_name_city UNIQUE (name, city)
);

CREATE TABLE categories (
    category_id SERIAL      PRIMARY KEY,
    name        VARCHAR(50) NOT NULL UNIQUE
);

CREATE TABLE events (
    event_id     SERIAL        PRIMARY KEY,
    organizer_id INT           NOT NULL REFERENCES organizers(user_id)
                               ON DELETE RESTRICT,
    venue_id     INT           NOT NULL REFERENCES venues(venue_id)
                               ON DELETE RESTRICT,
    category_id  INT           NOT NULL REFERENCES categories(category_id)
                               ON DELETE RESTRICT,
    title        VARCHAR(150)  NOT NULL,
    start_time   TIMESTAMP     NOT NULL,
    end_time     TIMESTAMP     NOT NULL,
    status       VARCHAR(20)   NOT NULL DEFAULT 'scheduled',
    CONSTRAINT chk_events_time   CHECK (end_time > start_time),
    CONSTRAINT chk_events_status
        CHECK (status IN ('draft', 'scheduled', 'completed', 'cancelled'))
);

CREATE TABLE sessions (
    session_id SERIAL       PRIMARY KEY,
    event_id   INT          NOT NULL REFERENCES events(event_id)
                            ON DELETE CASCADE,
    title      VARCHAR(150) NOT NULL,
    start_time TIMESTAMP    NOT NULL,
    end_time   TIMESTAMP    NOT NULL,
    CONSTRAINT chk_sessions_time CHECK (end_time > start_time)
);

CREATE TABLE session_speakers (
    session_id INT NOT NULL REFERENCES sessions(session_id) ON DELETE CASCADE,
    speaker_id INT NOT NULL REFERENCES speakers(user_id)    ON DELETE CASCADE,
    PRIMARY KEY (session_id, speaker_id)
);

CREATE TABLE ticket_types (
    ticket_type_id SERIAL        PRIMARY KEY,
    event_id       INT           NOT NULL REFERENCES events(event_id)
                                 ON DELETE CASCADE,
    name           VARCHAR(50)   NOT NULL,
    price          NUMERIC(10,2) NOT NULL CHECK (price >= 0),
    quantity       INT           NOT NULL CHECK (quantity > 0),
    CONSTRAINT uq_ticket_types_event_name UNIQUE (event_id, name)
);

CREATE TABLE bookings (
    booking_id SERIAL      PRIMARY KEY,
    user_id    INT         NOT NULL REFERENCES users(user_id)
                           ON DELETE RESTRICT,
    booked_at  TIMESTAMP   NOT NULL DEFAULT now(),
    status     VARCHAR(20) NOT NULL DEFAULT 'pending',
    CONSTRAINT chk_bookings_status
        CHECK (status IN ('pending', 'confirmed', 'cancelled'))
);

CREATE TABLE tickets (
    ticket_id      SERIAL      PRIMARY KEY,
    booking_id     INT         NOT NULL REFERENCES bookings(booking_id)
                               ON DELETE CASCADE,
    ticket_type_id INT         NOT NULL REFERENCES ticket_types(ticket_type_id)
                               ON DELETE RESTRICT,
    code           VARCHAR(30) NOT NULL UNIQUE
);

CREATE TABLE payments (
    payment_id SERIAL         PRIMARY KEY,
    booking_id INT            NOT NULL UNIQUE
                              REFERENCES bookings(booking_id)
                              ON DELETE CASCADE,
    amount     NUMERIC(10,2)  NOT NULL CHECK (amount > 0),
    method     VARCHAR(20)    NOT NULL,
    status     VARCHAR(20)    NOT NULL DEFAULT 'pending',
    CONSTRAINT chk_payments_method
        CHECK (method IN ('card', 'cash', 'bank_transfer')),
    CONSTRAINT chk_payments_status
        CHECK (status IN ('pending', 'completed', 'failed', 'refunded'))
);
