import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// Loaded again here (also done by playwright.config.ts / global-setup.ts) —
// test files run in their own worker process, so don't rely on module-load
// order in the main process.
process.loadEnvFile("/Users/carterking/Projects/dad/.env");

// /markets/[id] vendor facts -> "Add to company queue" (spec §8, last
// bullet, PLAN.json Task 3). Same migration-gated red state as
// market-record.spec.ts: this fails with a Postgres "relation \"markets\"
// does not exist" error against the hosted project until Carter applies
// Task 1's migration — that is the expected red, not a bug here.
const MARKET_NAME = "Market Record Test — Vendor Queue";
const VENDOR_FACT_TEXT = "Acme Health Analytics gained meaningful hospital-system share in 2025.";
const VENDOR_NAME = "Acme Health Analytics";
const VENDOR_DOMAIN = "acme-health-test.example";
const VENDOR_TIER = "Challenger";
const VENDOR_WHY = "Fast-growing challenger with strong hospital references.";

let marketId: string;

function anonClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}

async function signedInClient() {
  const supabase = anonClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: process.env.RUNNER_EMAIL!,
    password: process.env.RUNNER_PASSWORD!,
  });
  if (error) throw error;
  return supabase;
}

// Bypasses RLS — only ever used to hard-delete the companies row this spec's
// real UI click creates. companies has no delete policy in v1 (matching
// every other table), and unlike enrich-e2e.spec.ts's reused "E2E Test Co",
// the real addVendorAsCompany action deliberately has no domain dedupe
// (PLAN.json Task 3), so re-running this test would otherwise pile up a
// fresh row on every run.
function serviceRoleClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
}

test.beforeAll(async () => {
  const supabase = await signedInClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userId = user!.id;

  // Find-or-create by name, same idempotent pattern as market-record.spec.ts.
  const { data: existingMarket, error: marketError } = await supabase
    .from("markets")
    .select("id")
    .eq("name", MARKET_NAME)
    .maybeSingle();
  if (marketError) throw marketError;
  if (existingMarket) {
    marketId = existingMarket.id;
  } else {
    const { data: created, error: insertError } = await supabase
      .from("markets")
      .insert({ name: MARKET_NAME, created_by: userId })
      .select("id")
      .single();
    if (insertError) throw insertError;
    marketId = created.id;
  }

  // Find-or-create the vendor fact by (market_id, text).
  const { data: existingFact, error: findError } = await supabase
    .from("facts")
    .select("id")
    .eq("market_id", marketId)
    .eq("text", VENDOR_FACT_TEXT)
    .maybeSingle();
  if (findError) throw findError;
  if (!existingFact) {
    const { error: factError } = await supabase.from("facts").insert({
      market_id: marketId,
      section: "vendors",
      text: VENDOR_FACT_TEXT,
      stats: { type: "player", name: VENDOR_NAME, domain: VENDOR_DOMAIN, tier: VENDOR_TIER, why: VENDOR_WHY },
    });
    if (factError) throw factError;
  }
});

test.afterEach(async () => {
  const service = serviceRoleClient();
  const { error } = await service.from("companies").delete().eq("domain", VENDOR_DOMAIN);
  if (error) throw error;
});

test.describe("market record: vendor -> company queue", () => {
  test("vendor fact shows name/domain/tier and 'Add to company queue' creates a company + enrich job", async ({
    page,
  }) => {
    await page.goto(`/markets/${marketId}?view=source`);

    const item = page.locator(".item", { hasText: VENDOR_FACT_TEXT });
    await expect(item).toBeVisible();
    await expect(item).toContainText(VENDOR_NAME);
    await expect(item).toContainText(VENDOR_DOMAIN);
    await expect(item).toContainText(VENDOR_TIER);
    await expect(item).toContainText(VENDOR_WHY);

    await item.getByRole("button", { name: "Add to company queue" }).click();

    const supabase = await signedInClient();
    await expect
      .poll(async () => {
        const { data } = await supabase.from("companies").select("name").eq("domain", VENDOR_DOMAIN).maybeSingle();
        return data?.name ?? null;
      })
      .toBe(VENDOR_NAME);

    const { data: company, error: companyError } = await supabase
      .from("companies")
      .select("id")
      .eq("domain", VENDOR_DOMAIN)
      .single();
    if (companyError) throw companyError;

    const { data: jobs, error: jobsError } = await supabase
      .from("enrichment_jobs")
      .select("kind, status")
      .eq("company_id", company.id)
      .order("created_at", { ascending: false })
      .limit(1);
    if (jobsError) throw jobsError;
    expect(jobs?.[0]?.kind).toBe("enrich");
    expect(jobs?.[0]?.status).toBe("queued");
  });
});
