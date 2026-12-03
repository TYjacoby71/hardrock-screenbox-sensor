# Sending reports to the back office

The app can send each finished report to a central inbox, so a fleet-wide
picture can be built from what the sales technicians measure. It is **off in
the shipped app** and built so it can be switched on later without touching any
screen code.

## What it is for

The technicians (not the customers) carry the app. When a test is finished —
all four readings taken — the app can POST that report to an endpoint you run.
Reports pile up on the phone when there is no signal on site and go up next time
the phone is online.

## What is sent

One JSON document per test (`SyncPayload`, schema 1), from
`app/src/sync/index.ts`:

- the test (name, who tested, load condition, the frozen warning limits),
- the machine (name, make/model, serial, type, nameplate values),
- the machine's map location,
- each reading's summary and full analysis result.

The raw samples are **not** sent unless `includeRawCaptures` is turned on; they
make the upload much larger but let the analysis be re-run centrally later.

## How to turn it on in a build

Everything is in `app/src/config/brand.json` under `sync`:

```json
"sync": {
  "enabled": true,
  "endpoint": "https://your-inbox.example.com/reports",
  "label": "the office",
  "headers": { "x-api-key": "..." },
  "includeRawCaptures": false
}
```

- `enabled` + a valid `https://` `endpoint` together switch the feature on.
  Until both are set, nothing is queued and nothing is sent.
- `label` is the words the technician sees ("sent to the office").
- `headers` are added to every upload, e.g. a key your inbox checks. Do not
  commit a real secret to source control; inject it at build time. A Supabase
  anon/publishable key is safe to ship because it is public by design.
- Rebuild the app for the stores. No screen code changes.

## The receiving end

A ready-to-deploy Supabase inbox is in `supabase/` — a table and an Edge
Function that checks a shared key and stores each report. Deploy steps are in
[../supabase/README.md](../supabase/README.md). Deploy it to a project of its
own, not one holding other data.

Any small HTTPS endpoint works instead, as long as it reads the `x-api-key`
header and returns `2xx` for "received"; anything else is treated as a refusal
and the report stays queued on the phone.

The app never holds your cloud login. It only knows the one endpoint and the
headers above, so a leaked build cannot reach anything else.

## What the technician sees and controls

- **First launch:** a one-time notice (`app/src/ui/Disclosure.tsx`) states what
  the app collects and, when sharing is on, that reports go to `label`.
- **Settings → Sharing reports:** an On/Off switch (default on), a count of
  sent and waiting reports, and a "Send now" button. The section is hidden
  entirely when the build has sharing off.

## Store compliance

Both app stores require data that leaves the phone to be declared. The
first-launch notice and the Settings switch exist for that. Fill in the data
Apple's "App Privacy" and Google's "Data safety" forms ask for, matching what
`SyncPayload` actually contains, before submitting a build with sharing on.
