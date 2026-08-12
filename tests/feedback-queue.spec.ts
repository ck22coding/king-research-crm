import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// Service role: feedback RLS grants select/insert only — resolving and
// deleting are maintainer actions. Cleaning up after ourselves therefore has
// to bypass it, or every run leaves a junk row in the real queue.
const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

test.describe("feedback queue", () => {
  const body = `playwright feedback probe ${Date.now()}`;

  test.afterAll(async () => {
    await admin.from("feedback").delete().eq("body", body);
  });

  test("an added item persists across a reload", async ({ page }) => {
    await page.goto("/companies");
    await page.getByRole("button", { name: /feedback/i }).click();

    const box = page.locator(".fb-composer textarea");
    await box.fill(body);
    await box.press("Enter");
    await expect(page.locator(".fb-msg").filter({ hasText: body })).toBeVisible();
    await expect(box).toHaveValue("");

    // The whole point of a queue is surviving the tab you typed it in.
    await page.reload();
    await page.getByRole("button", { name: /feedback/i }).click();
    await expect(page.locator(".fb-msg").filter({ hasText: body })).toBeVisible();
  });

  test("the sidebar nav is untouched", async ({ page }) => {
    // The button deliberately isn't a .nav-item; this pins that down next to
    // the feature that would break it.
    await page.goto("/companies");
    await expect(page.locator(".nav-item")).toHaveCount(2);
  });
});
