# iddi-secretaria

Secretaría app for Iglesia de Dios (Israelita): where secretaries record services, sermons,
attendance, letters, agreements and circulars. A second app, **Obreros** (working name), will show
each level (society or department, local church, zone, nation, international) the information that
belongs to it.

## Status (27 Nov 2026)

- The first version of the app was removed to start again from an approved PRD and screen sketches.
  Its code is still in this repository's history (commit `a3316fe`) if anything needs to be looked up.
- The product requirements are in the PRD "IDDI Secretaría + Obreros" (Claude doc, Church Projects).
- `supabase/migrations` records what is live in the shared Supabase project (`kzaqibqbskoucabnaabf`):
  the per-app roles foundation (shared with Finance, keep), and the first Secretaría tables (kept for
  now; to be reshaped or removed once the PRD is approved).

## Next

1. Approve the PRD.
2. Sketch and approve the screens of Secretaría and Obreros.
3. Rebuild.
