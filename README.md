# iddi-secretaria

Secretaría IDDI — Iglesia de Dios (Israelita). Secretaries record people, positions and church life by level;
Obreros and Congregación (coming releases) read the same database.

- **Plan:** "PRD — IDDI Secretaría + Obreros + Congregación" (Claude doc, Church Projects).
- **Database:** Supabase project `iddi-secretaria` (`djtxsjqjlbkadkixdulg`), separate from Finance.
  Migrations in `supabase/migrations`. Reads are limited by row-level security; every change goes through a
  checked database function and is written to `audit_log`.
- `supabase/finance-project-legacy/`: the first version's tables, still in Finance's project, to be removed.

## Release 1 — people and structure (built 6 Dec 2026)
- Church structure (international → national → zone → church → societies and departments), copied by name from Finance.
- Members and families: every field in the PRD, society membership, photo with consent (admins only).
- Societies and departments; local board (Encargado, Suplente, Secretario, Tesorero, others; society Líder and Secretario).
- Who may name whom: the zone (or above) names a church's Encargado and Suplente and the national level is notified;
  the Encargado local (or the zone) names the board and society leaders.
- Directory of people in charge by department, zone, country.
- Churches and structure for zone level and above.
- Sign-in: Google, approved church domains only, and only people who hold a position (plus the Master Administrator).

## Files in Google Drive
Photos and documents are kept in the church's Google Shared drive, in folders by country, zone, church and person,
created automatically. The `drive` Edge Function (supabase/functions/drive) talks to Google with a robot account;
the database (`file_begin`, `file_finish`, `file_open`, `file_remove`) decides who may save or see each file.
Secrets in Supabase: `GOOGLE_SERVICE_ACCOUNT` (the robot's JSON key) and `DRIVE_ID` (the Shared drive or a folder in it).
The robot is a Content manager, so removed files go to the Shared drive's trash (recoverable for 30 days).

## Run and test
- Static site, no build step: `python3 -m http.server 8080`.
- Browser test with the practice database (js/practice-db.js): `NODE_PATH=$(npm root -g) node tests/ui.test.mjs`.
- Practice mode for testers: https://iddi-secretaria.vercel.app/?practica=1 (sample data in the browser only, nothing saved).
