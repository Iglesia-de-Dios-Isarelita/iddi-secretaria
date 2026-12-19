# Finance side of "naming a Tesorero in Secretaría"

These pieces live in **Finance's** Supabase project (iddi-finance), not in Secretaría's. They are kept here so the
Secretaría repo shows the whole link. Nothing here changes how Finance approves access: the request appears in
Finance as a pending access ("Por aprobar") and Finance's administrator approves or rejects it as usual.

- `20261219040000_secretaria_tesorero_request.sql` — a Finance database function, callable only with Finance's
  service role, that finds the Finance church by its locality name and leaves a pending Administración Local access.
- `functions/from-secretaria/index.ts` — Finance Edge Function (deployed with verify_jwt off, because the sign-in it
  receives is Secretaría's). It asks Secretaría's database, with the person's own Secretaría sign-in, whether the
  request is real (`finance_link_payload`), and only then calls the function above.
