// Receives a finished report from the Screen Box Analyzer phone app and stores
// it in public.screen_reports.
//
// The app is not a signed-in user, so this function does its own check with a
// shared key instead of a JWT (deploy it with verify_jwt = false). The app
// sends the key in the `x-api-key` header; set the same value in the function's
// INGEST_API_KEY secret.
//
// Secrets used (set in the Supabase dashboard, Edge Functions > reports):
//   INGEST_API_KEY             the shared key the app must send
//   SUPABASE_URL               provided automatically
//   SUPABASE_SERVICE_ROLE_KEY  provided automatically
//
// See supabase/README.md for deploy steps.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Pulls a few fields out of the report for the table's own columns. Anything
// missing just comes back null; the full report is kept in `payload` regardless.
function columns(payload: Record<string, unknown>) {
  const test = (payload.test ?? {}) as Record<string, unknown>;
  const machine = (payload.machine ?? {}) as Record<string, unknown> | null;
  const location = (payload.location ?? {}) as Record<string, unknown> | null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    app: typeof payload.app === "string" ? payload.app : null,
    sent_at: typeof payload.sentAt === "string" ? payload.sentAt : null,
    machine_name: machine && typeof machine.name === "string" ? machine.name : null,
    machine_serial: machine && typeof machine.serial === "string" ? machine.serial : null,
    tested_by: typeof test.testedBy === "string" ? test.testedBy : null,
    load_condition: typeof test.loadCondition === "string" ? test.loadCondition : null,
    nameplate_rpm: num(test.nameplateRpm),
    latitude: location ? num(location.latitude) : null,
    longitude: location ? num(location.longitude) : null,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json(405, { error: "Use POST." });

  // Shared-key check. A constant-time compare would be nicer, but a plain one is
  // fine here: the key is long and random, and this is behind HTTPS.
  const expected = Deno.env.get("INGEST_API_KEY");
  if (!expected) return json(500, { error: "The receiver is not configured." });
  if (req.headers.get("x-api-key") !== expected) return json(401, { error: "Not authorised." });

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json(400, { error: "Body is not JSON." });
  }

  // Only accept what this version understands, and insist on a test id so the
  // same report sent twice updates in place rather than piling up.
  if (payload.schema !== 1) return json(400, { error: "Unsupported report version." });
  const test = (payload.test ?? {}) as Record<string, unknown>;
  const testId = test.id;
  if (typeof testId !== "string" || testId.length === 0) return json(400, { error: "Report has no test id." });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { error } = await supabase
    .from("screen_reports")
    .upsert({ test_id: testId, payload, ...columns(payload) }, { onConflict: "test_id" });

  if (error) {
    console.error("insert failed", error);
    return json(500, { error: "Could not store the report." });
  }
  return json(200, { ok: true, testId });
});
