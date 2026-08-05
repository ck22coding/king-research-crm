"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// Mirrors app/(app)/companies/[id]/actions.ts's setFactStatus/approveFact/
// denyFact almost verbatim — same runtime allowlist and `from`-pinned
// transitions (see that file's comments for the full rationale), just
// selecting/revalidating on market_id instead of company_id. Markets have no
// legacy fact sections (facts_section_valid only ever allows the 9 spec §4
// slugs on a market-parented row), so there's no REPORT_SECTION_SLUGS-style
// filtering to carry over here.
//
// ponytail: duplicated from companies/[id]/actions.ts, the parent column
// differs — factor out only if a third parent type ever appears.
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
    .update({ status, reviewed_at: new Date().toISOString() })
    .eq("id", factId)
    .eq("status", from)
    .select("market_id")
    .single();
  if (error || !data) return; // realtime refresh keeps stale UI honest
  revalidatePath(`/markets/${data.market_id}`);
}

// The review gate's two halves (spec §2: "identical" to the company side).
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
    .select("market_id")
    .single();
  if (error || !data) return;
  revalidatePath(`/markets/${data.market_id}`);
}

// Queues a deck build: a kind='generate' job the local runner answers with
// ranking + spec assembly over approved facts only (spec §7). Refuses while
// a suggested source is pending or a job is already active — same double
// guard as companies/[id]/actions.ts's generateReport. Unlike the company
// side, no section filter is needed on the pending-review check: the
// facts_section_valid constraint already guarantees every market-parented
// fact is one of the 9 spec sections, so there's no legacy slug to exclude.
export async function generateDeck(marketId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const [{ data: active }, { data: pending }] = await Promise.all([
    supabase
      .from("enrichment_jobs")
      .select("id")
      .eq("market_id", marketId)
      .in("status", ["queued", "running"])
      .limit(1),
    supabase
      .from("facts")
      .select("id")
      .eq("market_id", marketId)
      .eq("status", "included")
      .is("reviewed_at", null)
      .limit(1),
  ]);
  if (active?.length || pending?.length) return;

  await supabase.from("enrichment_jobs").insert({ market_id: marketId, requested_by: user.id, kind: "generate" });
  revalidatePath(`/markets/${marketId}`);
}

// Queues a research run (spec §3), and doubles as the scope-refine action
// (spec §3.1). When the scout stops with a clarifying question it writes
// `markets.scope_question` and runs no topic nodes; the page renders a
// banner with an input for that question. Submitting it here calls this same
// action with a non-empty `scope` field in the FormData — there's no
// separate scope column in the migration (Task 1), so the refinement is
// stashed on `includes` and the question is cleared immediately (rather than
// waiting on the next runner write) before the new job is queued.
// Vendor facts (section='vendors', stats.type='player') already carry a
// candidate company's name/domain (spec §8, last bullet) — market research
// doubles as company-pipeline sourcing. Inserts a companies row + queues its
// first enrich job in one action, mirroring addCompany
// (app/(app)/companies/actions.ts) + enrichCompany (companies/[id]/actions.ts)
// combined, since this button does both steps at once.
// ponytail: no domain dedupe on double-click, add if this becomes a real
// annoyance — same gap addCompany already accepts for the manual "+ New" flow.
export async function addVendorAsCompany(marketId: string, factId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { data: fact, error: factError } = await supabase
    .from("facts")
    .select("stats")
    .eq("id", factId)
    .eq("market_id", marketId)
    .single();
  if (factError || !fact) return;

  const stats = fact.stats as { name?: string; domain?: string } | null;
  const name = stats?.name?.trim();
  const domain = stats?.domain?.trim();
  if (!name || !domain) return;

  const { data: company, error: insertError } = await supabase
    .from("companies")
    .insert({ name, domain, created_by: user.id })
    .select("id")
    .single();
  if (insertError || !company) return;

  // kind omitted — defaults to 'enrich', same as enrichCompany.
  await supabase.from("enrichment_jobs").insert({ company_id: company.id, requested_by: user.id });
  revalidatePath(`/markets/${marketId}`);
  revalidatePath("/companies");
}

export async function researchMarket(marketId: string, formData?: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const scope = formData?.get("scope");
  if (typeof scope === "string" && scope.trim()) {
    await supabase.from("markets").update({ includes: scope.trim(), scope_question: null }).eq("id", marketId);
  }

  // ponytail: check-then-insert race is possible (mirrors enrichCompany's
  // own documented gap) — the DB backstops it via
  // enrichment_jobs_one_active_per_market, so a duplicate just runs later.
  const { data: active } = await supabase
    .from("enrichment_jobs")
    .select("id")
    .eq("market_id", marketId)
    .in("status", ["queued", "running"])
    .limit(1);
  if (active?.length) return;

  await supabase.from("enrichment_jobs").insert({ market_id: marketId, requested_by: user.id });
  revalidatePath(`/markets/${marketId}`);
}
