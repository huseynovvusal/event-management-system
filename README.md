![Event Management System](docs/images/cover.png)

# Event Management System

A small web app for my Database Management Systems final project.
It runs on my PostgreSQL database, so you can see the procedures, triggers and views working live.

## How to run

```bash
docker compose up --build
```

Open http://localhost:3000. The first start takes about half a minute, because the migrations create about 1.3 million rows.

Without Docker: copy `.env.example` to `.env`, then run `npm install`, `npm run migrate` and `npm start`.

## Architecture

![Architecture](docs/images/architecture.png)

- **app**: TypeScript + Express. Every page sends SQL to the database and shows that SQL at the bottom.
- **db**: PostgreSQL 16 with 12 tables, 3 views, 3 functions, 3 procedures and 4 triggers.
- Both containers run on the Docker network `event-net`.
- The database is created by the files in `migrations/`. The app applies the new ones when it starts.

## Booking a ticket

![Booking flow](docs/images/booking-flow.png)

The app only runs `CALL sp_book_tickets(...)`. The rules are checked inside PostgreSQL. If a rule is broken, the page shows the error from PostgreSQL.

## Reports

The Reports page runs the queries from my report (Q6, Q7, Q9, Q14) on the live data.

## Note

The SQL in `migrations/` is rebuilt from my report, so the test data has different IDs than the examples in the report.
