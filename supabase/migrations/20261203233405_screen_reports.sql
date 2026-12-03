-- Where finished reports from the phone app land.
--
-- One row per test. The whole report is kept in `payload` (jsonb); a few fields
-- are pulled out as columns so the fleet can be queried without digging into the
-- json. See supabase/functions/reports for the endpoint that writes here.

create table if not exists public.screen_reports (
  id              uuid primary key default gen_random_uuid(),
  -- The app's own test id. Unique so a report that is sent twice updates in place.
  test_id         text not null unique,
  app             text,
  received_at     timestamptz not null default now(),
  sent_at         timestamptz,

  -- Pulled out of the payload for easy filtering and a fleet view.
  machine_name    text,
  machine_serial  text,
  tested_by       text,
  load_condition  text,
  nameplate_rpm   numeric,
  latitude        double precision,
  longitude       double precision,

  payload         jsonb not null
);

create index if not exists screen_reports_serial_idx   on public.screen_reports (machine_serial);
create index if not exists screen_reports_received_idx on public.screen_reports (received_at desc);

-- Locked down. The Edge Function writes with the service role, which bypasses
-- RLS; with RLS on and no policy, nobody using a public (anon) key can read or
-- write. Add a policy later if you build a dashboard with signed-in users.
alter table public.screen_reports enable row level security;
