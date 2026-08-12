import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// Loaded again here (also done by playwright.config.ts / global-setup.ts) —
// test files run in their own worker process, so don't rely on module-load
// order in the main process.
process.loadEnvFile("/Users/carterking/Projects/dad/.env");

// Live seed: supabase/seed.sql. Same fixture fact remove-flow.spec.ts uses —
// Waystar's growth_signals "38 open roles" — reset in beforeEach so the suite
// is self-resetting.
const WAYSTAR_ID = "c0000000-0000-4000-8000-000000000001";
const FIXTURE_FACT_ID = "f0000000-0000-4000-8000-000000000107";
const HOME_SECTION = "growth_signals";
const FACT_TEXT = "38 open roles";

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

test.describe("cancel an enrichment", () => {
  // Inserted as 'running' with a fresh heartbeat under a fake owner, NEVER as
  // 'queued'. A queued row on the prod queue is claimable by a developer's live
  // paired runner, which would run real paid research to satisfy a UI test —
  // the hazard king-research-runner#7 fixes on the runner suite. A 'running'
  // row with someone else's lease is inert: no runner claims it, and the stale
  // sweep only fires on runner startup.
  async function insertActiveJob() {
    const supabase = await signedInClient();
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from("enrichment_jobs")
      .insert({
        company_id: WAYSTAR_ID,
        status: "running",
        started_at: now,
        heartbeat_at: now,
        claimed_by: `cancel-spec-${process.pid}`,
        requested_by: (await supabase.auth.getUser()).data.user!.id,
      })
      .select("id")
      .single();
    if (error) throw error;
    return { supabase, jobId: data.id };
  }

  test("Cancel stops the run, restores the company, and reads as cancelled not failed", async ({
    page,
  }) => {
    const { supabase, jobId } = await insertActiveJob();
    try {
      await page.goto(`/companies/${WAYSTAR_ID}`);

      const cancel = page.getByTestId("cancel-enrichment");
      await expect(cancel).toBeVisible();
      await cancel.click();

      // The job is terminal and carries the sentinel the pill keys off.
      await expect
        .poll(async () => {
          const { data } = await supabase
            .from("enrichment_jobs")
            .select("status, error")
            .eq("id", jobId)
            .single();
          return `${data?.status}|${data?.error}`;
        })
        .toMatch(/^failed\|cancelled:/);

      // The company was restored — the whole point. The runner's lease-lost
      // path deliberately does NOT restore it, so a cancel that skipped this
      // would strand Waystar at 'in_progress' forever.
      const { data: company } = await supabase
        .from("companies")
        .select("status")
        .eq("id", WAYSTAR_ID)
        .single();
      expect(company?.status).toBe("ready");

      // Neutral "Cancelled", never the red "Failed" — nothing went wrong.
      await page.reload();
      await expect(page.locator(".status.cancelled")).toBeVisible();
      await expect(page.locator(".status.failed")).toHaveCount(0);
      // And the button is gone once nothing is in flight.
      await expect(page.getByTestId("cancel-enrichment")).toHaveCount(0);
    } finally {
      await supabase
        .from("enrichment_jobs")
        .update({ status: "done", error: null })
        .eq("id", jobId);
      await supabase.from("companies").update({ status: "ready" }).eq("id", WAYSTAR_ID);
    }
  });

  test("Cancel is absent when nothing is running", async ({ page }) => {
    await page.goto(`/companies/${WAYSTAR_ID}`);
    await expect(page.getByTestId("cancel-enrichment")).toHaveCount(0);
  });
});

test.describe("move a fact between sections", () => {
  test.beforeEach(async () => {
    const supabase = await signedInClient();
    const { error } = await supabase
      .from("facts")
      .update({ section: HOME_SECTION, status: "included", reviewed_at: new Date().toISOString() })
      .eq("id", FIXTURE_FACT_ID);
    if (error) throw error;
  });

  test("re-files a fact into the chosen section", async ({ page }) => {
    const supabase = await signedInClient();
    try {
      await page.goto(`/companies/${WAYSTAR_ID}?view=source`);

      // Scope to the fixture fact by its text, not "first in the card" —
      // Waystar seeds several growth_signals facts.
      const item = page.locator(".item", { hasText: FACT_TEXT });
      await expect(item).toBeVisible();
      await item.locator(".fact-move select").selectOption("risk_flags");
      await item.getByRole("button", { name: "Move", exact: true }).click();

      await expect
        .poll(async () => {
          const { data } = await supabase.from("facts").select("section").eq("id", FIXTURE_FACT_ID).single();
          return data?.section;
        })
        .toBe("risk_flags");
    } finally {
      await supabase.from("facts").update({ section: HOME_SECTION }).eq("id", FIXTURE_FACT_ID);
    }
  });

  test("offers only live report sections — never a legacy slug", async ({ page }) => {
    await page.goto(`/companies/${WAYSTAR_ID}?view=source`);
    const options = await page.locator(".fact-move select").first().locator("option").allTextContents();
    // The retired `news` section is History-only; a fact moved into it would
    // silently vanish from the report, so it must not be offered.
    expect(options).not.toContain("News & announcements (legacy)");
    expect(options).not.toContain("Segmentation (legacy)");
    expect(options).toContain("Risk Flags");
  });
});
