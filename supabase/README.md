# Back-office inbox (Supabase)

This folder is the receiving end for the phone app's report sending (see
`docs/back-office-sync.md`). It is **not deployed** here — it is deploy-ready
code you stand up on a Supabase project of your own.

- `migrations/..._screen_reports.sql` — the table that holds finished reports.
- `functions/reports/` — the Edge Function the app POSTs to.

## One-time setup

You need the Supabase CLI and a project. Do not reuse a project that holds
unrelated data; make one for this.

```bash
# from the repo root
supabase login
supabase link --project-ref <your-project-ref>

# create the table
supabase db push

# pick a long random shared key and store it as a function secret
supabase secrets set INGEST_API_KEY="$(openssl rand -hex 24)"

# deploy the endpoint. It does its own key check, so no JWT.
supabase functions deploy reports --no-verify-jwt
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to the function
automatically; you do not set those.

The endpoint is then:

```
https://<your-project-ref>.functions.supabase.co/reports
```

## Point the app at it

In `app/src/config/brand.json`, set the `sync` block and rebuild the app:

```json
"sync": {
  "enabled": true,
  "endpoint": "https://<your-project-ref>.functions.supabase.co/reports",
  "label": "the office",
  "headers": { "x-api-key": "<the same key you set as INGEST_API_KEY>" },
  "includeRawCaptures": false
}
```

The key shipped in the app only lets a build drop reports into this one inbox.
It cannot read anything back and cannot reach the rest of the project, because
the table has row-level security on with no public policy and the function holds
the service-role key server-side, never in the app.

## Check it works

```bash
curl -i -X POST \
  -H "Content-Type: application/json" \
  -H "x-api-key: <your key>" \
  --data '{"schema":1,"app":"test","sentAt":"2026-01-01T00:00:00Z","test":{"id":"demo-1","testedBy":"me"},"machine":{"serial":"S-1","name":"Demo"},"location":null,"readings":{}}' \
  https://<your-project-ref>.functions.supabase.co/reports
```

A second POST with the same `test.id` updates the row instead of adding one.

## Seeing the reports

In the Supabase dashboard, Table editor > `screen_reports`, or the SQL editor:

```sql
select received_at, machine_name, machine_serial, tested_by, latitude, longitude
from screen_reports
order by received_at desc;
```

The whole report, including every reading, is in the `payload` column.
