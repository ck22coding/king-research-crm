import { createClient } from "@/lib/supabase/server";
import CompaniesTable from "./companies-table";
import RealtimeRefresh from "@/lib/realtime";

// Server component: authenticated-read RLS covers this fetch for any
// signed-in user (supabase/migrations/20260715120000_initial_schema.sql).
export default async function CompaniesPage() {
  const supabase = await createClient();

  const companiesPromise = supabase
    .from("companies")
    .select("id, name, domain, ownership, status, updated_at")
    .order("updated_at", { ascending: false });
  // Each company's status pill keys off its LATEST job: queued/running →
  // spinner, failed → loud red pill with the error. Fetched newest-first,
  // reduced to first-per-company below. The explicit limit matches
  // PostgREST's max_rows (which would silently cap us anyway); newest-first
  // ordering means truncation only ever drops OLD rows, which the
  // latest-per-company reduction never needed.
  // enrichment_jobs now also carries market-parented rows (company_id null)
  // since the market pipeline migration — this list is company-only, so
  // exclude those explicitly rather than let them corrupt the bucketing below.
  const jobsPromise = supabase
    .from("enrichment_jobs")
    .select("company_id, status, error, kind")
    .not("company_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1000);
  // getClaims() (not getUser()) verifies the JWT locally against the
  // project's cached JWKS instead of round-tripping to the Auth server —
  // same reasoning as proxy.ts, which already gates this route the same
  // way. We still need a fresh call here (page.tsx runs in its own request
  // context, proxy.ts's result isn't passed through) but this makes it a
  // local check instead of a second network hop.
  const claimsPromise = supabase.auth.getClaims();

  // Loud "your runner isn't connected" banner: only when the signed-in user
  // has a job actually waiting on it, and their heartbeat is missing/stale.
  // Pending check is its own filtered query — the 1000-row pill window above
  // can drop an old queued job once other users pile newer jobs on top.
  // runner_heartbeats' RLS only restricts reads to authenticated users, not
  // to the caller's own row (supabase/migrations/20260723120000_per_user_runners.sql),
  // so the .eq("user_id", ...) filters below are load-bearing, not redundant
  // with RLS — they must stay. That means this wave still needs the user's
  // id first, but it doesn't need to wait for the (often slower, unrelated)
  // companies/jobs queries above too — await it on its own (companies/jobs
  // are already in flight from the lines above, so this doesn't block them)
  // instead of via the combined Promise.all all three used to share.
  const { data: claims } = await claimsPromise;
  const userId = claims?.claims.sub;
  const secondWavePromise = userId
    ? Promise.all([
        supabase.from("runner_heartbeats").select("last_seen_at").eq("user_id", userId).maybeSingle(),
        supabase
          .from("enrichment_jobs")
          .select("id", { count: "exact", head: true })
          .eq("requested_by", userId)
          .in("status", ["queued", "running"]),
      ])
    : Promise.resolve([{ data: null }, { count: 0 }]);

  const [{ data: companies }, { data: jobs }, [{ data: hb }, { count: myPendingCount }]] = await Promise.all([
    companiesPromise,
    jobsPromise,
    secondWavePromise,
  ]);

  type JobRow = { status: string; error: string | null };
  const latestJobByCompany: Record<string, JobRow> = {};
  // Partial is a property of the RESEARCH run, so it reads off the latest
  // kind='enrich' job, not the latest job overall — the normal flow puts a
  // clean kind='generate' job after the enrich, and reading partial off that
  // would silently clear the warning (same reason as the record page).
  const latestEnrichByCompany: Record<string, JobRow> = {};
  for (const j of jobs ?? []) {
    if (!j.company_id) continue; // belt-and-suspenders; the query above already excludes these
    latestJobByCompany[j.company_id] ??= j;
    if (j.kind === "enrich") latestEnrichByCompany[j.company_id] ??= j;
  }

  const myPending = (myPendingCount ?? 0) > 0;
  const runnerOffline =
    myPending && (!hb || Date.now() - new Date(hb.last_seen_at).getTime() > 120_000);

  return (
    <>
      {runnerOffline && (
        <div className="empty" data-testid="runner-offline">
          Your runner isn&rsquo;t connected — jobs will wait until it is.{" "}
          <a href="/onboarding">Set it up →</a>
        </div>
      )}
      <RealtimeRefresh />
      <CompaniesTable
        companies={companies ?? []}
        latestJobByCompany={latestJobByCompany}
        latestEnrichByCompany={latestEnrichByCompany}
      />
    </>
  );
}
