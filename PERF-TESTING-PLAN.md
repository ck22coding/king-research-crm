# Performance & Conformance Testing Plan

Answers the question: *"Is there a standard set of tests or benchmarks we can
build into our process?"* Yes — three of them are genuine open-source suites
written against published standards. This doc names them, prices them, gives
copy-paste config, and is explicit about what they can't do for you.

**Bottom line up front:** add two small test files to the Playwright suite you
already have (~3 hours total, $0 ongoing — the GitHub repo is public, so CI
minutes are free), then decide later whether the bigger Lighthouse CI setup is
worth it. Full reasoning below.

---

## What kind of problem is this?

"I clicked a tab and nothing happened for a second" is a **latency** problem,
not a throughput one — throughput is about how much traffic a system handles
per second (irrelevant here; this is a single person clicking once).

Latency itself splits into three flavors, and this bug is specifically the
third one:

| Flavor | What it measures | Example |
|---|---|---|
| Network latency | Time for a request to travel to a server and back | A slow API call |
| Render latency | Time for the browser to turn received data into pixels | A big table taking a while to draw |
| **Input / perceived latency** | Time from "I clicked" to "I saw *any* response" | **This bug** |

Google's Core Web Vitals has an official name and threshold for exactly this
third category: **INP — Interaction to Next Paint**. It replaced an older,
narrower metric called FID (First Input Delay) as an official Core Web Vital
on **March 12, 2024**. INP is the standard vocabulary for "I clicked and the
screen didn't react."

One caveat worth knowing: Core Web Vitals as Google publishes them are
measured per full page load (LCP, CLS) or aggregated across a page's entire
visit (INP). There's no official "this one client-side tab switch took X ms"
metric in the standard — which is exactly why the tests below (a direct
timing assertion, and Lighthouse) matter: they let you hold a specific
in-app interaction to the *published* INP bar, even though the standard
itself doesn't measure that interaction in isolation.

---

## What's already here (don't re-add this)

- **Playwright** (`@playwright/test` 1.61.1) is already installed with 20
  spec files in `tests/`, real auth via stored session state, and a
  `playwright.config.ts`. Every recommendation below reuses this — no new
  test runner.
- **No CI exists yet.** There's no `.github/workflows/` directory, so nothing
  currently gates a merge or a deploy on tests passing. Vercel will build and
  deploy on push regardless of whether `npm test` would pass.
- **No accessibility, performance, or bundle-size tooling** is installed —
  no axe-core, no Lighthouse CI, no web-vitals, no size-limit.
- The repo (`ck22coding/king-research-crm`) is **public on GitHub**, which
  matters for cost: GitHub Actions minutes are free and unlimited on public
  repos. Every "ongoing cost" below assumes that.

---

## Recommended suites

| Tool | Tests against | Catches | Setup | Ongoing cost | Gates a build? |
|---|---|---|---|---|---|
| **A Playwright timing assertion against the published INP bar** | INP thresholds (web.dev / Core Web Vitals) | The exact bug class: a specific click-to-response taking too long | 1–2 hrs (zero new dependencies) | $0 (free CI minutes, public repo) | **Yes** |
| **axe-core** (`@axe-core/playwright`) | WCAG 2.2 AA (W3C standard) | Missing alt text, contrast failures, ARIA misuse, keyboard traps, unlabeled form fields | 1–2 hrs | $0 | **Yes** |
| **Lighthouse CI** (`@lhci/cli`) | Google Lighthouse (Core Web Vitals + best practices) | Full-page LCP/CLS/performance-score regressions in lab conditions | 3–5 hrs (new CI workflow, plus tuning thresholds so they don't flake) | $0 CI minutes; report storage is free (temporary public storage) | **Yes**, via `assert` config |
| **Vercel Speed Insights** (`@vercel/speed-insights`) | Same Core Web Vitals, measured from real visitors | Whether real users on real devices/networks actually hit the targets — the only one of these that would have shown you the *actual* 1-second delay in production | 15–30 min | Free tier on your current Vercel plan (capped monthly data points — check your plan if traffic grows) | **No** — monitoring only, can't fail a build |
| `@next/playwright`'s `instant()` helper | Next.js's own instant-navigation contract (not a third-party standard) | Structurally proves every route can render an instant client-side shell | See below — not recommended yet | — | Only after a large prerequisite change |

Two things deliberately **not** recommended:

- **`size-limit`** — Next already prints a First Load JS table per route on
  every `next build`, for free, with nothing installed. Add `size-limit` only
  once you have a specific route you're actively trying to keep under a byte
  budget; adding a budget tool before you have a budget is the tool
  recommending itself.
- **The raw `web-vitals` npm package** — `@vercel/speed-insights` already
  wraps it. Installing both would just be two ways of collecting the same
  numbers.

### Why `instant()` isn't ready for this repo

`@next/playwright` is real — a matching version (`16.2.10`) exists for this
exact Next release, and it exports the `instant()` helper documented in
`node_modules/next/dist/docs/01-app/02-guides/instant-navigation.md`. But:

1. Next's own docs mark the feature `version: draft` and the package
   description says **"Experimental. This API is not yet stable."**
2. `unstable_instant` only works with **Cache Components** enabled
   (`cacheComponents: true` in `next.config.ts`) — a `use cache` /
   Suspense-per-segment architecture. This app's `next.config.ts` doesn't use
   it, and the current pages (e.g. `app/(app)/companies/page.tsx`) are plain
   server components with direct `await` Supabase calls, not that pattern.

Adopting it means restructuring how every page fetches data first — a
multi-day architecture project, not a testing add-on. Worth revisiting if
this app ever adopts Cache Components for other reasons; not worth doing
just to get this test.

---

## Concrete config

### 1. Playwright timing test against the INP bar (do this first)

No new dependency — `@playwright/test` is already installed.

```ts
// tests/nav-responsiveness.spec.ts
import { test, expect } from "@playwright/test";

// Published Core Web Vitals INP thresholds (web.dev/inp):
//   good <= 200ms, needs-improvement <= 500ms, poor > 500ms.
// We gate CI on the 500ms ceiling and treat 200-500ms as something to watch,
// not fail on yet — tighten to 200ms once Speed Insights shows real p75s
// comfortably under it.
const INP_CEILING_MS = 500;

test("clicking into a company responds within the INP budget", async ({ page }) => {
  await page.goto("/companies");
  const row = page.getByRole("link").first();

  const start = Date.now();
  await row.click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const elapsed = Date.now() - start;

  expect(elapsed, `nav took ${elapsed}ms, INP ceiling is ${INP_CEILING_MS}ms`)
    .toBeLessThan(INP_CEILING_MS);
});
```

Add one of these per flow that matters (companies list → record, markets
list → record). Don't write one for every link in the app — build-time
validation isn't available here (see `instant()` above), so this is the
substitute, and it only earns its keep on flows you actually care about.

### 2. axe-core

```bash
npm install -D @axe-core/playwright
```

```ts
// tests/a11y.spec.ts
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("companies page has no serious/critical WCAG 2.2 AA violations", async ({ page }) => {
  await page.goto("/companies");
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
    .analyze();

  const blocking = results.violations.filter((v) =>
    ["serious", "critical"].includes(v.impact ?? "")
  );
  expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([]);
});
```

Filtering to `serious`/`critical` (rather than failing on every `minor`
finding) is a deliberate choice — it keeps the gate meaningful instead of
noisy. Repeat per authenticated page you want covered.

### 3. Lighthouse CI (second increment, not day one)

```json
// lighthouserc.json
{
  "ci": {
    "collect": {
      "startServerCommand": "npm run build && npm run start",
      "url": ["http://localhost:3000/companies"],
      "numberOfRuns": 3
    },
    "assert": {
      "assertions": {
        "categories:performance": ["error", { "minScore": 0.85 }],
        "largest-contentful-paint": ["error", { "maxNumericValue": 2500 }],
        "cumulative-layout-shift": ["error", { "maxNumericValue": 0.1 }],
        "total-blocking-time": ["error", { "maxNumericValue": 300 }]
      }
    },
    "upload": { "target": "temporary-public-storage" }
  }
}
```

Thresholds above are the published Core Web Vitals "good" bars (LCP ≤ 2.5s,
CLS ≤ 0.1) plus a reasonable Total Blocking Time budget.

**Real wrinkle specific to this app:** `/companies` and every other
meaningful page require a signed-in session (`playwright.config.ts` loads
`tests/.auth/runner.json` as `storageState` for exactly this reason).
Lighthouse CI doesn't know about that storage state — it hits the URL cold
and will just get redirected to the login screen. You'd need to either point
Lighthouse at a route that doesn't require auth, or inject the session
cookie into Lighthouse's Puppeteer instance yourself (`puppeteerScript` /
`puppeteerLaunchOptions` in the collect config). That's the extra hour or two
in the setup estimate above — it's not a copy-paste-and-done tool for an
authenticated app like this one.

### 4. GitHub Actions workflow (needed regardless — none exists today)

```yaml
# .github/workflows/checks.yml
name: checks
on: [pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: npx playwright test
```

Adding Lighthouse later is one more `run:` line (`npx @lhci/cli@0.15.x
autorun`) once the auth wrinkle above is solved.

### 5. Vercel Speed Insights (independent of everything above)

```bash
npm install @vercel/speed-insights
```

```tsx
// app/layout.tsx — add inside <body>
import { SpeedInsights } from "@vercel/speed-insights/next";
// ...
<SpeedInsights />
```

This can't fail a build — it's field data, collected after code ships, not a
pre-merge gate. Add it anyway: it's the only item on this list that tells you
what real users actually experienced, which is how this bug was found in the
first place. Lab tools (Lighthouse, Playwright timing) tell you what *should*
happen on a clean checkout; this tells you what *did* happen on someone's
phone on hotel wifi.

---

## What none of these can ever cover

Every suite above tests against an external standard. This app's own rules
have no external standard to test against — they only exist in this
codebase, so they only get caught by hand-written tests. Concretely:

- **The status pill precedence logic** — `lib/format.tsx`'s
  `deriveBriefStatus()` (around line 65) decides, in order: a `failed` job
  wins over everything; an active `queued`/`running` job means "in progress"
  even if `companies.status` disagrees; a `partial:`-prefixed error on the
  *enrich* job (not just the latest job) means "partial," specifically
  because a clean `generate` job routinely runs after a partial enrich and
  would otherwise silently hide the warning. No conformance suite has an
  opinion on any of that — it's this product's own contract. (Already
  covered by hand: `tests/history-view.spec.ts`, `tests/partial-report.spec.ts`.)
- **The runner-offline banner** — `app/(app)/companies/page.tsx` (lines
  40–56) shows the banner only when *this specific signed-in user* has a
  pending job **and** their heartbeat is stale by more than exactly 120
  seconds. That threshold and that scoping are business decisions, not
  standards. Covered by `tests/runner-offline-banner.spec.ts` — keep it.
- **The enrich → review → generate flow** — the rule that PDF generation may
  only run over sources that were explicitly Approved or Denied
  (`reviewed_at` gating in `app/(app)/companies/[id]/page.tsx`, the
  review-gate popover) is a compliance rule specific to this product.
  Covered by `tests/review-gate.spec.ts` and `tests/enrich-e2e.spec.ts`.
- **PDF report contents** — whether the generated PDF actually contains the
  7 sections with the sources that were approved (`app/(app)/companies/[id]/pdf/route.ts`)
  is not something any standard checks. Covered by `tests/pdf-report.spec.ts`
  and `tests/pdf-cap.spec.ts`.
- **The pairing/runner-claim flow** — the one-time pairing code system that
  lets a user's own machine claim jobs (`tests/pairing.spec.ts`,
  `tests/pair-api.spec.ts`) is entirely bespoke to this product's
  self-hosted-runner architecture.

None of the suites above touch any of this. They're not a replacement for
the existing hand-written Playwright specs — they're a second, independent
layer that catches a different class of bug (a real click-to-paint
regression, a real WCAG violation) that hand-written business-logic tests
aren't shaped to catch.

---

## If you only do one thing

Add **the Playwright timing test against the published INP ceiling** (config
#1 above). It's the cheapest item on this list (no new dependency, ~1 hour),
it directly targets the bug that prompted this question, and it's graded
against a real published number (INP ≤ 500ms = "needs improvement" or
worse per Google's own Core Web Vitals thresholds) rather than a number this
team invented.

Add axe-core right after — it's nearly as cheap and, unlike the timing test,
it keeps paying off on every new page you build from here on, automatically,
against a standard (WCAG 2.2 AA) that has nothing to do with the bug that
prompted this but is worth having anyway.

Lighthouse CI and Vercel Speed Insights are good next steps, not day-one
ones — Lighthouse costs real setup time here because of the auth wrinkle,
and Speed Insights is valuable but can't stop a bad deploy the way the other
two can.

**Total cost to do the recommended minimum (items 1 and 2, plus the CI
workflow to run them):** roughly 3–4 hours of one-time setup, $0 ongoing.
