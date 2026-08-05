import { test, expect, type Browser } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// Loaded again here (also done by playwright.config.ts / global-setup.ts) —
// test files run in their own worker process, so don't rely on module-load
// order in the main process.
process.loadEnvFile("/Users/carterking/Projects/dad/.env");

// /markets/[id] — DB-backed record page (2026-08-05 market pipeline).
// Fixtures are found-or-created (idempotent, like pdf-report.spec.ts's
// notEnrichedCompanyId) since there is no markets fixture in seed.sql yet —
// the migration that creates the `markets` table lives in db-drafts/ only
// (Task 1) and is NOT pushed to the hosted project this suite normally runs
// against. Against hosted, every test below is expected to fail with a
// Postgres "relation \"markets\" does not exist" error until Carter applies
// the migration — that is the correct red state for a test-first,
// migration-gated feature (see Task 1/2 handoff notes), not a bug here.
const MARKET_NOT_RESEARCHED_NAME = "Market Record Test — Not Researched";
const MARKET_GATE_NAME = "Market Record Test — Gate";
const MARKET_BANNERS_NAME = "Market Record Test — Banners";
const GATE_FACT_TEXT = "Two challengers gained meaningful share in the back half of 2025";
const SCOPE_QUESTION = "Did you mean the US market for X, or the broader global market?";
const COVERAGE_NOTE = "Free sources cover only the top 5 vendors — smaller players are likely undercounted.";

let notResearchedId: string;
let gateMarketId: string;
let gateFactId: string;
let bannersMarketId: string;

async function signedInClient() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
  const { error } = await supabase.auth.signInWithPassword({
    email: process.env.RUNNER_EMAIL!,
    password: process.env.RUNNER_PASSWORD!,
  });
  if (error) throw error;
  return supabase;
}

// Find-or-create by name, re-applying `extra` on every run so the fixture is
// deterministic even if a previous interrupted run mutated it (e.g. via
// researchMarket clearing scope_question) — same rationale as
// pdf-report.spec.ts's beforeAll always re-stamping report_narrative.
// `createdBy` satisfies the "authenticated insert" RLS policy
// (created_by = auth.uid()) — only needed on the insert path.
async function upsertMarket(
  supabase: Awaited<ReturnType<typeof signedInClient>>,
  name: string,
  extra: Record<string, unknown>,
  createdBy: string,
) {
  const { data: existing, error } = await supabase.from("markets").select("id").eq("name", name).maybeSingle();
  if (error) throw error;
  if (existing) {
    if (Object.keys(extra).length) {
      const { error: updateError } = await supabase.from("markets").update(extra).eq("id", existing.id);
      if (updateError) throw updateError;
    }
    return existing.id as string;
  }
  const { data: created, error: insertError } = await supabase
    .from("markets")
    .insert({ name, created_by: createdBy, ...extra })
    .select("id")
    .single();
  if (insertError) throw insertError;
  return created.id as string;
}

test.beforeAll(async () => {
  const supabase = await signedInClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userId = user!.id;

  notResearchedId = await upsertMarket(supabase, MARKET_NOT_RESEARCHED_NAME, {}, userId);

  gateMarketId = await upsertMarket(
    supabase,
    MARKET_GATE_NAME,
    { categories: ["Category A", "Category B", "Category C"], customer_org_type: "Hospital systems" },
    userId,
  );

  bannersMarketId = await upsertMarket(
    supabase,
    MARKET_BANNERS_NAME,
    { scope_question: SCOPE_QUESTION, coverage_note: COVERAGE_NOTE, partial_sections: ["personas", "processes"] },
    userId,
  );

  // Gate fact: find-or-create by (market_id, text), same idempotent pattern.
  const { data: existingFact, error: findError } = await supabase
    .from("facts")
    .select("id")
    .eq("market_id", gateMarketId)
    .eq("text", GATE_FACT_TEXT)
    .maybeSingle();
  if (findError) throw findError;
  if (existingFact) {
    gateFactId = existingFact.id;
  } else {
    const { data: createdFact, error: factError } = await supabase
      .from("facts")
      .insert({ market_id: gateMarketId, section: "challenges", text: GATE_FACT_TEXT, status: "included" })
      .select("id")
      .single();
    if (factError) throw factError;
    gateFactId = createdFact.id;
    const { error: sourceError } = await supabase
      .from("sources")
      .insert({ fact_id: gateFactId, publisher: "Test Publisher", url: "https://example.com/market-gate-fixture" });
    if (sourceError) throw sourceError;
  }
});

async function setGateFactReviewed(reviewed_at: string | null) {
  const supabase = await signedInClient();
  const { error } = await supabase.from("facts").update({ status: "included", reviewed_at }).eq("id", gateFactId);
  if (error) throw error;
  // No stray active job left by a crashed run (a queued job would render
  // Generate deck as a disabled "Working…" button in the next test).
  const { error: jobError } = await supabase
    .from("enrichment_jobs")
    .update({ status: "done" })
    .eq("market_id", gateMarketId)
    .in("status", ["queued", "running"]);
  if (jobError) throw jobError;
}

// Fresh per-test auth context — same refresh-token-race rationale as
// remove-flow.spec.ts / review-gate.spec.ts.
async function freshPage(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({ baseURL });
  const auth = await context.request.post("/api/test-auth", {
    data: { email: process.env.RUNNER_EMAIL, password: process.env.RUNNER_PASSWORD },
  });
  if (!auth.ok()) throw new Error(`/api/test-auth failed: ${auth.status()} ${await auth.text()}`);
  return { context, page: await context.newPage() };
}

test.describe("market record: not-researched state", () => {
  test("Research is primary, Generate/Download deck disabled", async ({ page }) => {
    await page.goto(`/markets/${notResearchedId}`);

    const download = page.getByRole("button", { name: "Download deck" });
    await expect(download).toBeVisible();
    await expect(download).toBeDisabled();
    await expect(download).toHaveAttribute("aria-disabled", "true");
    await expect(download).toHaveAttribute("title", "Research this market first");

    await expect(page.locator(".toolbar").getByRole("button", { name: "Generate deck" })).toHaveCount(0);

    const research = page.getByRole("button", { name: "Research" });
    await expect(research).toBeEnabled();
    await expect(research).toHaveClass(/\bprimary\b/);
  });
});

test.describe("market record: review gate", () => {
  test.beforeEach(async () => {
    await setGateFactReviewed(null); // one pending suggestion
  });

  test.afterEach(async () => {
    // Leave the fixture reviewed between runs, mirroring review-gate.spec.ts.
    await setGateFactReviewed(new Date().toISOString());
  });

  test("pending suggestion: Download-deck popover + Suggested badge in Source view", async ({
    browser,
    baseURL,
  }) => {
    const { context, page } = await freshPage(browser, baseURL);

    await page.goto(`/markets/${gateMarketId}?view=source`);
    const item = page.locator(".item", { hasText: GATE_FACT_TEXT });
    await expect(item.getByText("Suggested")).toBeVisible();

    await page.goto(`/markets/${gateMarketId}`);
    await page.getByRole("button", { name: "Download deck" }).click();
    const dialog = page.locator(".gate-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Review suggested sources first");

    await context.close();
  });

  test("approving the last suggestion unlocks the gate — Generate deck offered", async ({
    browser,
    baseURL,
  }) => {
    const { context, page } = await freshPage(browser, baseURL);

    await page.goto(`/markets/${gateMarketId}?view=source`);
    const item = page.locator(".item", { hasText: GATE_FACT_TEXT });
    await expect(item.getByText("Suggested")).toBeVisible();
    await item.getByRole("button", { name: "Approve" }).click();

    await expect(item.getByText("Suggested")).toHaveCount(0);
    await expect(item.getByRole("button", { name: "Remove from deck" })).toBeVisible();

    await expect(page.locator(".toolbar").getByRole("button", { name: "Generate deck" })).toBeVisible();

    await context.close();
  });

  test("denying the suggestion clears the gate too (fact removed)", async ({ browser, baseURL }) => {
    const { context, page } = await freshPage(browser, baseURL);

    await page.goto(`/markets/${gateMarketId}?view=source`);
    const item = page.locator(".item", { hasText: GATE_FACT_TEXT });
    await expect(item.getByText("Suggested")).toBeVisible();
    await item.getByRole("button", { name: "Deny" }).click();

    await expect(item).toHaveCount(0);

    await page.goto(`/markets/${gateMarketId}`);
    await expect(page.locator(".toolbar").getByRole("button", { name: "Generate deck" })).toBeVisible();

    await context.close();
  });

  test("Generate deck enqueues a kind='generate' job for the runner", async ({ browser, baseURL }) => {
    await setGateFactReviewed(new Date().toISOString()); // review already complete

    const { context, page } = await freshPage(browser, baseURL);
    await page.goto(`/markets/${gateMarketId}`);
    await page.locator(".toolbar").getByRole("button", { name: "Generate deck" }).click();

    const supabase = await signedInClient();
    await expect
      .poll(async () => {
        const { data } = await supabase
          .from("enrichment_jobs")
          .select("kind, status")
          .eq("market_id", gateMarketId)
          .order("created_at", { ascending: false })
          .limit(1);
        return data?.[0] ? `${data[0].kind}:${data[0].status}` : "none";
      })
      .toBe("generate:queued");

    // Settle it so the fixture never wedges (no delete policy).
    const { error } = await supabase
      .from("enrichment_jobs")
      .update({ status: "done" })
      .eq("market_id", gateMarketId)
      .in("status", ["queued"]);
    if (error) throw error;

    await context.close();
  });
});

test.describe("market record: static banners", () => {
  test("scope_question renders as a banner above everything, with a refine-scope input", async ({ page }) => {
    await page.goto(`/markets/${bannersMarketId}`);

    const banner = page.getByTestId("scope-question");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Did you mean the US market");
    await expect(banner.locator('input[name="scope"]')).toBeVisible();
    await expect(banner.getByRole("button", { name: "Re-run Research" })).toBeVisible();
  });

  test("coverage_note renders as a persistent banner on the Deck view only", async ({ page }) => {
    await page.goto(`/markets/${bannersMarketId}`); // default view = deck
    const note = page.getByTestId("coverage-note");
    await expect(note).toBeVisible();
    await expect(note).toContainText("Free sources cover only the top 5 vendors");

    await page.goto(`/markets/${bannersMarketId}?view=source`);
    await expect(page.getByTestId("coverage-note")).toHaveCount(0);
  });

  test("partial_sections renders a loud amber banner", async ({ page }) => {
    await page.goto(`/markets/${bannersMarketId}`);
    const banner = page.getByTestId("partial-report");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("incomplete");
    await expect(banner).toContainText("Buyer Personas");
    await expect(banner).toContainText("Key Processes");
  });
});
