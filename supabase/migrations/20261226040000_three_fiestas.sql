-- The church has only three fiestas (owner, 25 Dec 2026): Pascua, Pentecostés and Cabañas. One of each per year and country.
alter table public.holiday_seasons drop constraint if exists holiday_seasons_fiesta;
alter table public.holiday_seasons add constraint holiday_seasons_fiesta check (name in ('Pascua','Pentecostés','Cabañas'));
create unique index if not exists holiday_seasons_once on public.holiday_seasons(organization_id, name, (extract(year from start_date))) where active;
