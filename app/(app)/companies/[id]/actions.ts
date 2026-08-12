"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { REPORT_SECTIONS } from "@/lib/pdf/report";
import { CANCELLED_PREFIX } from "@/lib/format";
import type { FactSection } from "@/lib/supabase/database.types";

// Same filtered set the page and pdf route gate on — a legacy-slug fact
// (History-only, never in the PDF) must not wedge Generate into a silent
// no-op while the button renders enabled (codex). company_summary is the
// TL;DR card, never a fact section.
const REPORT_SECTION_SLUGS = REPORT_SECTIONS.map((s) => s.slug).filter(
  (s): s is Exclude<(typeof REPORT_SECTIONS)[number]["slug"], "company_summary"> => s !== "company_summary",
);

// The migration's "authenticated update" policy on facts is `using (true)` —
// any signed-in user can curate, so no can_enrich check here.
// `from` pins the transition to the state the button was RENDERED against:
// a stale Remove (drawn while included, clicked after a colleague already
// removed it) must be a no-op. Server actions are directly callable, so
// don't trust the caller.
// Runtime transition allowlist. `from` is caller-supplied and TypeScript
// unions don't exist at runtime — a hand-crafted call must not invent
// transitions the UI never offers. Post-pivot (§E) the two states are
// symmetric: Remove from report, and Restore for walking a removal back.
const LEGAL_TRANSITIONS: Record<string, string[]> = {
  included: ["removed"],
  removed: ["included"],
};

export async function setFactStatus(
  factId: string,
  status: "included" | "removed",
  from: "included" | "removed",
) {
  if (!LEGAL_TRANSITIONS[from]?.includes(status)) return;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("facts")
    // Any explicit curation (Remove/Deny/Restore) counts as a review — it
    // stamps reviewed_at so the fact stops gating the PDF (see approveFact).
    .update({ status, reviewed_at: new Date().toISOString() })
    .eq("id", factId)
    .eq("status", from)
    .select("company_id")
    .single();
  if (error || !data) return; // realtime refresh keeps stale UI honest
  revalidatePath(`/companies/${data.company_id}`);
}

// Re-file a fact into a different report section. The runner's categorizer is
// good but not perfect — the retired `news` section existed partly because
// events that belonged in acquisitions_partnerships kept landing elsewhere —
// so a human needs a way to correct one without re-running research.
//
// `from` pins the move to the section the menu was RENDERED against, same
// rationale as setFactStatus: a stale menu (drawn before a colleague moved the
// same fact) must be a no-op rather than bouncing it back.
//
// `to` is checked against REPORT_SECTION_SLUGS at runtime, not just in the type
// signature: server actions are directly callable and TS unions don't exist at
// runtime, so an invented slug must not reach the DB. Moving INTO a legacy slug
// (news/segmentation/market_sizing) is deliberately impossible — those are
// History-only, and a fact parked there would silently vanish from the report.
// Moving OUT of one is allowed, which is how the ~500 legacy `news` rows get
// rescued one at a time.
export async function moveFactSection(factId: string, to: FactSection, from: FactSection) {
  if (!REPORT_SECTION_SLUGS.includes(to as (typeof REPORT_SECTION_SLUGS)[number])) return;
  if (to === from) return;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("facts")
    // Re-filing is curation, so it stamps reviewed_at like every other explicit
    // action here — that both clears the review gate and moves the prose
    // freshness watermark, so the narrative regenerates against the new layout.
    .update({ section: to, reviewed_at: new Date().toISOString() })
    .eq("id", factId)
    .eq("section", from)
    .select("company_id")
    .single();
  if (error || !data) return; // realtime refresh keeps stale UI honest
  revalidatePath(`/companies/${data.company_id}`);
}

// Form wrapper for the section <select>. Kept separate from moveFactSection so
// the core action keeps a typed signature that direct callers (and tests) can
// use, while the UI stays a plain form with no client-side JS.
export async function moveFactSectionForm(factId: string, from: FactSection, formData: FormData) {
  await moveFactSection(factId, String(formData.get("section") ?? "") as FactSection, from);
}

// The review gate's two halves. Facts land from the runner with reviewed_at
// null ("suggested"), and the PDF route refuses to generate while any exist.
// Approve keeps the fact included and stamps it reviewed; Deny removes it.
// Both are pinned to the suggested state (`reviewed_at is null`) — a stale
// Deny drawn before a colleague approved must be a no-op, not silently
// remove an approved fact (same rationale as setFactStatus's `from` pin).
export async function approveFact(factId: string) {
  await reviewFact(factId, "included");
}

export async function denyFact(factId: string) {
  await reviewFact(factId, "removed");
}

async function reviewFact(factId: string, status: "included" | "removed") {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("facts")
    .update({ status, reviewed_at: new Date().toISOString() })
    .eq("id", factId)
    .eq("status", "included")
    .is("reviewed_at", null)
    .select("company_id")
    .single();
  if (error || !data) return;
  revalidatePath(`/companies/${data.company_id}`);
}

// Queues a prose build: a kind='generate' job the local runner picks up and
// answers with ranking + synthesis only (no research). Only meaningful once
// every suggested source is reviewed — the prose must come from approved
// sources — so it refuses while any suggestion is pending, and the same
// active-job guard as enrichCompany applies (DB unique index backstops both).
export async function generateReport(companyId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const [{ data: active }, { data: pending }] = await Promise.all([
    supabase
      .from("enrichment_jobs")
      .select("id")
      .eq("company_id", companyId)
      .in("status", ["queued", "running"])
      .limit(1),
    supabase
      .from("facts")
      .select("id")
      .eq("company_id", companyId)
      .eq("status", "included")
      .in("section", REPORT_SECTION_SLUGS)
      .is("reviewed_at", null)
      .limit(1),
  ]);
  if (active?.length || pending?.length) return;

  await supabase
    .from("enrichment_jobs")
    .insert({ company_id: companyId, requested_by: user.id, kind: "generate" });
  revalidatePath(`/companies/${companyId}`);
}

// Queues an enrichment run (Task 8). status defaults to 'queued' per the
// table default; requested_by comes from the server-side session, never the
// client — the insert RLS policy requires requested_by = auth.uid(). No
// client-side status flip here: Task 7's realtime subscription (lib/realtime.tsx)
// already reflects the new row as a spinner pill everywhere it's open.
export async function enrichCompany(companyId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  // ponytail: check-then-insert race is possible (no unique index on active
  // jobs); harmless — the runner serializes jobs per company (in-process
  // lock), so a duplicate just runs later and dedups to zero new facts.
  const { data: active } = await supabase
    .from("enrichment_jobs")
    .select("id")
    .eq("company_id", companyId)
    .in("status", ["queued", "running"])
    .limit(1);
  if (active?.length) return;

  await supabase.from("enrichment_jobs").insert({ company_id: companyId, requested_by: user.id });
  revalidatePath(`/companies/${companyId}`);
}

// Stops the active run — the "I clicked Enrich by accident" escape hatch.
//
// Writes in the SAME order runner/index.mjs's own failure path uses: restore
// the company first, flip the job's terminal status last, because the job
// status is the commit signal the UI and the runner both key off. Getting this
// backwards leaves a window where the job reads finished while the company
// still reads in_progress.
//
// We must restore the company ourselves. The runner's lease-lost branch
// (index.mjs ~:2961) deliberately returns WITHOUT restoring it — correct when a
// stale-sweep hands the job to another worker that will finish it, wrong here,
// because after a cancel nobody picks it up and the company would sit at
// 'in_progress' forever.
//
// Cancelling a RUNNING job needs no runner cooperation: its heartbeat is
// guarded on (id, status='running', claimed_by=me), so the next beat (~30s)
// comes back with zero rows, and the runner kills its `claude` children and
// abandons the job on its own.
//
// 'failed' + the `cancelled:` sentinel rather than a real 'cancelled' status:
// enrichment_jobs' check constraint is queued/running/done/failed, and adding a
// value means a migration for something the existing `partial:` note pattern
// already models. lib/format.tsx turns the sentinel back into its own pill.
export async function cancelEnrichment(companyId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { data: active } = await supabase
    .from("enrichment_jobs")
    .select("id")
    .eq("company_id", companyId)
    .in("status", ["queued", "running"])
    .order("created_at", { ascending: false })
    .limit(1);
  const job = active?.[0];
  if (!job) return; // already finished on its own — nothing to cancel

  // 'ready' only if a brief already exists; a company cancelled on its FIRST
  // run goes back to 'queued' rather than claiming a report it never got.
  const { data: anyFacts } = await supabase.from("facts").select("id").eq("company_id", companyId).limit(1);
  const { error: restoreError } = await supabase
    .from("companies")
    .update({ status: anyFacts?.length ? "ready" : "queued" })
    .eq("id", companyId);
  if (restoreError) return; // leave the job alone rather than half-cancel it

  await supabase
    .from("enrichment_jobs")
    .update({
      status: "failed",
      error: `${CANCELLED_PREFIX} stopped from the web app`,
      finished_at: new Date().toISOString(),
    })
    .eq("id", job.id)
    .in("status", ["queued", "running"]); // lost the race to a real finish? leave it
  revalidatePath(`/companies/${companyId}`);
}
