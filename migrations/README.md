# Migrations

These SQL files create the database for the app.

- `001_schema.sql`: the 12 tables
- `002_data.sql`: test data (about 1.3 million rows)
- `003_views.sql`: the views
- `004_functions.sql`: the functions
- `005_procedures.sql`: the procedures
- `006_triggers.sql`: the triggers
- `007_indexes.sql`: the indexes

## How to apply them

```bash
npm run migrate
```

It runs only the files that are not applied yet, in order. Each file runs in its own transaction, so if one fails, nothing from that file is saved. The applied files are saved in the table `schema_migrations`.

With Docker you don't need to do anything, because the app container runs the migrations every time it starts.

## How to add a new one

Create a new file with the next number, for example `008_add_rating.sql`, and run `npm run migrate` again. Don't change files that are already applied.

## Note

I rebuilt these scripts from my report. The main parts are the same as in the report, for example the `events` and `payments` tables, `v_event_overview`, `sp_book_tickets` and the triggers. Some parts the report only describes in words, so I wrote them again myself, for example `sp_cancel_booking` and `sp_cancel_event`. The test data is also generated again, so the IDs and names are different from the examples in the report.
