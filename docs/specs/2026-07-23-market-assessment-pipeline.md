# Spec: Market Assessment research pipeline

- **Status:** Design / proposed. The research **skill is built** (`market-jumpstart`, in the plugin repo); everything below it — migration, runner orchestration, web tab, deck assembly — is proposed.
- **Date:** 2026-07-23
- **Owner:** Carter
- **Related:** `2026-07-23-topic-graph-enrichment.md` (the diamond this copies), `2026-07-22-per-user-runners.md`, `market-assessment/` (TASK.md, CHECKLIST.md, templates/README.md, scripts/README.md), `BUILD.md` §G.

## 1. Summary

Give markets the same end-to-end pipeline companies already have — **Research → suggested
sources → human review → Generate → Download** — with three differences that fall out of
what a market assessment actually is:

1. The research runs as a **diamond from day one** (scout → 9 parallel topic nodes → code
   merge → verify gate → synthesis). The company diamond landed the same day
   (`runner` `19cd4de` + fixes), so this is **not** a first implementation: the market
   pipeline reuses `runner/lib/topic-graph.mjs` and the `runScout` / `runTopic` /
   `runVerifyGate` / `runNode` skeleton rather than writing a second copy of any of it.
2. The scout's job is **shared vocabulary**, not identity. Nine blind topic nodes must
   agree on the market's three category names and its customer-organization type or the
   deck contradicts itself across slides.
3. The deliverable is a **`.pptx` file built by the worker**, not a document rendered on
   demand by the web app. That changes where the artifact lives (see §7).

The single product rule the whole design serves: **every figure is cited to a named
third-party source; nothing is derived, averaged, or estimated.** That constraint is why
the merge edge and the chart assembly are code, not model calls — code cannot be talked
into computing a number.

## 2. The model: what we copy from the company research tab

The company path is shipped and working. Copy it structurally; the table below is the
mapping, and everything in the left column already exists.

| Company (shipped) | Market (this spec) |
|---|---|
| `companies` row | `markets` row |
| `Enrich` → `enrichment_jobs(kind='enrich', company_id)` | `Research` → `enrichment_jobs(kind='enrich', market_id)` |
| runner runs `/company-preview` | runner runs the `market-jumpstart` diamond |
| facts land `status='included', reviewed_at=null` = **suggested source** | identical |
| Source view: Approve / Deny each suggestion | identical |
| PDF locked while `pendingReview > 0` (popup + 409 in `pdf/route.ts`) | Deck locked the same way |
| `Generate report` → `kind='generate'` → ranking + synthesis → `companies.report_narrative` | `Generate deck` → `kind='generate'` → ranking + spec assembly → `markets.deck_spec` |
| freshness watermark: `generated_at` vs `lastFactEvent` | identical |
| `Download PDF` → `/companies/[id]/pdf` | `Download deck` → stored `.pptx` (§7) |
| views: PDF report / Source / History | views: Deck / Source / History |
| realtime refresh on companies + jobs + facts | add `markets` to the publication |
| loud failure: red pill + error on hover + macOS banner | identical |

**The review gate is a hard requirement, not a nice-to-have** — `market-assessment/TASK.md`
and the `20260723130000_fact_review_gate` migration comment both state that the deck
cannot be generated until every suggested source is approved or denied. Because facts and
sources are shared tables (§4), markets inherit the working gate rather than re-implementing it.

## 3. Topology

```
                              ┌─► definition    (Haiku,  ≤4) ─┐
                              ├─► market_size   (Sonnet, ≤8) ─┤
                              ├─► segmentation  (Sonnet, ≤6) ─┤
 scout ──► [vocabulary        ├─► vendors       (Sonnet, ≤8) ─┤   [CODE EDGE:          [GATES:              [SYNTHESIS:
 (scope, 3 categories,        ├─► deals         (Sonnet, ≤6) ─┼─►  flatten + dedupe ─►  code checks, then ─► rank per section   ──► facts land
  customer_org_type,          ├─► challenges    (Haiku,  ≤5) ─┤     by group_key +      skeptic on what      (Haiku)]              'suggested'
  geography, coverage)]       ├─► personas      (Haiku,  ≤4) ─┤     source overlap;     survives]                                  + market row
                              ├─► processes     (Haiku,  ≤5) ─┤     NEVER collapse                                                 written
                              └─► regulatory    (Haiku,  ≤4) ─┘     a disagreement]
                                      (fan-out: parallel)          (zero tokens)        (cheap first)        (cheap)

                              ── human review: Approve / Deny every suggested source ──

 Generate ─► [per-slide-group spec calls, bounded] + [charts & timeline assembled in CODE from stats] ─► deck_spec ─► fill_deck.py ─► .pptx
```

### 3.1 Scout — vocabulary, and the stop-and-ask path

Model: Haiku. Budget: ~3 fetches. Output shape is in `SKILL.md` step 1a.

It fixes `canonical_market`, `geography`, `includes`/`excludes`, **exactly 3
`categories`**, `customer_org_type`, and a `coverage_outlook`, and passes them to every
topic node. `templates/README.md`'s cross-slide consistency checklist becomes the scout's
contract: the same three category names appear on slides 1, 4 and 6, and
`customer_org_type` on slides 1 and 9.

**Scope failure is a question, not a crash.** When the market name spans two markets or
is ambiguous, the scout returns `scope_ok:false` with a one-sentence
`clarifying_question`. The runner writes it to `markets.scope_question`, marks the job
`done`, and runs **no topic nodes** — the web shows the question with an input to refine
the scope, and Research re-runs with `scope=`. This is the market analogue of
company-preview's identity-mismatch refusal, adapted to the fact that a market's ambiguity
is usually resolvable by one human sentence rather than fatal.

### 3.2 Topic nodes ×9

Each is an isolated child `claude -p` with `sections=<slug>`, its own `fetch_budget`,
its own model, and its own timeout. In: the scout's vocabulary + `known_urls`. Out:
`{ section, facts, coverage_note, notes }`.

Model split is a **tunable knob**: Sonnet where the judgment is real (which estimate
counts as a distinct estimate, what's a material deal, who is genuinely a leader), Haiku
where the work is extraction. Promote or demote per section as quality dictates.

### 3.3 Failure containment

One topic node failing produces a **partial** assessment — the other eight merge and the
job completes, recording which sections failed on the market row. A market assessment
missing its personas section is useful; a failed job is not. Same rationale as the
company diamond §10.

## 4. Data model — reuse `facts` and `sources`

The lazy path is also the correct one: markets reuse the fact/source tables, which means
they inherit the review gate, the source dedup, the RLS policies, the realtime wiring, and
every curation UI component **unchanged**. A parallel `market_facts` tree would duplicate
all of it and give us two review gates to keep in sync.

```sql
create table public.markets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  geography text not null default 'US',
  parent_market text,
  includes text,
  excludes text,
  categories text[],                       -- exactly 3; the shared vocabulary
  customer_org_type text,
  coverage_outlook text check (coverage_outlook in ('good','thin','very thin')),
  coverage_note text,                      -- rendered; what free sources could not supply
  scope_question text,                     -- set when the scout stopped to ask (§3.1)
  partial_sections text[],                 -- topic nodes that failed this run
  status text not null default 'queued' check (status in ('queued','in_progress','ready')),
  deck_spec jsonb,                         -- { tokens, per_slide, charts, logos, generated_at }
  deck_path text,                          -- Storage object key for the built .pptx
  updated_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

-- facts get a second possible parent, exactly one of which is set
alter table public.facts
  add column market_id uuid references public.markets (id) on delete cascade,
  alter column company_id drop not null;

alter table public.facts add constraint facts_one_parent
  check ((company_id is null) <> (market_id is null));

-- the section enum becomes parent-dependent, so a market slug can never land
-- on a company and vice versa
alter table public.facts drop constraint facts_section_check;
alter table public.facts add constraint facts_section_valid check (
  (company_id is not null and section in (
     'leadership','news','money','growth_signals','regulatory',
     'risk_flags','segmentation','market_sizing',
     'acquisitions_partnerships','financials'))
  or (market_id is not null and section in (
     'definition','market_size','segmentation','vendors','deals',
     'challenges','personas','processes','regulatory'))
);
```

Note the two slugs that exist on **both** sides (`segmentation`, `regulatory`) with
different meanings. That is fine — the parent column disambiguates — but every query that
buckets facts by section must filter on the parent column too. Getting this wrong is the
most likely bug in the migration; the constraint above does not catch a *query* that
forgets it.

`enrichment_jobs` takes the same treatment: nullable `company_id`, new `market_id`, a
one-parent check, and the single active-job unique index split into two partial indexes
(one per parent column). **`kind` stays `('enrich','generate')`** — the target column says
which pipeline, the kind says which phase, and nothing new is needed.

RLS mirrors `companies` exactly: authenticated read; any signed-in user inserts a market;
enricher updates. Add `markets` to the `supabase_realtime` publication.

## 5. The merge edge — reuse `mergeTopicFacts`, add one guard

`runner/lib/topic-graph.mjs` already does this, generically: transitive union-find over
`group_key` and normalized source URLs, zero model calls, `absorbed` pairs returned so
every collapse is logged, and a unit-test file beside it. It takes `topicResults` and a
`knownNormalized` set and knows nothing company-specific. **Markets call it unchanged.**

One rule has to be added, and it belongs in that module next to the guard that is already
there:

> The shipped guard (`dfda64e`): *a shared URL merges UNLESS both sides already named a
> different `group_key`* — two sections citing one annual report are two claims, not one.
>
> The market guard: **a shared `group_key` merges UNLESS both sides' `stats` state a
> different value for the same quantity** — `tam` with the same `year`+`geography` but a
> different `value`, or `cagr` with the same window but a different `rate_pct`.

This matters because `market-jumpstart` deliberately gives **conflicting estimates the
same `group_key`** so the caller can render them side by side (`CHECKLIST.md` §2 requires
every disagreeing estimate shown and cited). Without the guard, `byGroupKey` folds three
disagreeing TAM figures into one and the product's central honesty claim is quietly false.

It is the same shape of bug the existing guard was written for, one level over: a
duplicate is visible and one click to clear; a silently-absorbed estimate is invisible.
Same fix, same place, same test file.

The `known_urls` drop and the "drop AFTER the merge" ordering both carry over as-is.

**Rejected alternative:** giving conflicting estimates *distinct* keys with a shared
prefix (`tam-us-2024/grand-view`) needs no runner change, but it makes the invariant
depend on the model emitting a consistent slug convention. Enforce it in code.

## 6. Gates — cheap code before expensive tokens

**6.1 Code gate (free).** Run before any skeptic call, because most of what can go wrong
is mechanically checkable:

- `(dated)` prefix present iff `stats.year` is >3 years old → fix the prefix, don't drop.
- `deals` outside the 7-year window, or with no month precision → drop from the timeline.
- Required `stats` keys missing for the declared `stats.type` → drop the stat, keep the
  text fact.
- Bare-homepage or report-index source URLs → drop that source (reuse `test-run.sh`'s regex).
- A fact with zero surviving sources → drop the fact.

**6.2 Skeptic (Haiku, targeted).** `riskyReason()` in `topic-graph.mjs` is the shipped
targeting rule and `runVerifyGate` the shipped caller (with `VERIFY_CALL_CAP = 12` already
bounding a pathological run). Extend `riskyReason` with a market branch rather than adding
a second gate — the caller, the contract, and the cap are all already right. Markets also
need their own `SECTION_WINDOWS_MONTHS` equivalent, since only `deals` has a hard window
(§4) and the rest use the `(dated)` flag instead of a cutoff.

Market-side triggers, on top of what code cannot settle:

- any numeric fact (`tam`, `cagr`, `share`, `concentration`, `segment_split`, `adoption`)
  with exactly **one** source,
- **every `share` fact regardless of source count** — a vendor market-share split is the
  single most fabricated artifact in market research, and it feeds a chart,
- any fact whose text contains a number that does not appear in `stats`.

Contract in `{ fact, sources[] }` → out `{ keep, reason, downgrade? }`. It fetches the
cited page and answers one question: *does this page actually state this number?* Prefer
`downgrade` (flag for the human) over a hard drop when unsure — the human review gate is
the backstop, and this is a pre-filter for it, not a replacement.

## 7. Generate — from approved facts to a deck

`kind='generate'` on a market job, enqueued only once every suggestion is reviewed:

1. **Rank** each section by importance (existing Sonnet/Haiku ranking pass, unchanged in
   shape) over **approved facts only**.
2. **Assemble charts and the timeline in CODE** from `stats` — the size-over-time series
   from cited `tam` points, the share chart from `share` facts, the M&A timeline from
   `acquisition` stats. No model call touches a number. A series with fewer than two
   cited points is omitted and named in the coverage note; **the chart is allowed to be
   thin.** This is the mechanism that makes cite-don't-calculate enforceable rather than
   aspirational.
3. **Per-slide-group prose calls**, each small and schema-bounded: definition & uses ·
   categories table · challenges · market composition · ecosystem tiers · personas ·
   processes · deal themes · opportunities · exec summary and conclusions (last, since it
   summarizes the rest). Same fan-out discipline as research — ten bounded calls beat one
   267-token call.
   - **Opportunities** seed from `market-assessment/opportunity-themes.md`, researching
     which seeds the reviewed evidence actually supports, and appending any new validated
     theme back to that file.
4. Merge into the skeleton `make_spec_skeleton.py` emits, write `markets.deck_spec` with a
   `generated_at` watermark computed **before** the fact fetch (same ordering rule as
   `runSynthesisPass` — a curation landing mid-generation must read as newer than the
   spec, never falsely fresh).
5. **Build the file**: `fill_deck.py spec.json -o out.pptx`, upload to Supabase Storage,
   write `markets.deck_path`.

**Why the worker builds the file and the web app doesn't.** The company PDF is generated
on demand in the web app because `lib/pdf/` is pure JS (`pdf-lib`). The deck is not:
`fill_deck.py` needs `python-pptx`, `openpyxl`, `lxml`, and `Pillow`, and logo fetching
needs network egress. Porting that to JS to satisfy Vercel would be a large rewrite of a
working, QA'd pipeline. So the artifact is **built once by the worker and stored**, and
Download serves a signed Storage URL. `soffice` is only used for optional render QA and is
not required in any deployment.

Unfilled tokens are dropped by the assembly step and named in the coverage note. **An
empty slot is a correct outcome; an invented one is not.**

## 8. Web tab — `/markets/[id]`

A near-copy of `app/(app)/companies/[id]/page.tsx`, with `markets` replacing static
`lib/markets-data.ts` (which stays only until this lands).

- Views: **Deck / Source / History** (mirrors PDF report / Source / History).
- Toolbar: `Research` (secondary once researched) · `Generate deck` / `Download deck`
  behind the same three-state gate the company page uses (not researched → disabled;
  suggestions pending → popover explaining the review gate; reviewed but stale → Generate).
- `scope_question` renders above everything as a prompt with an input, when set.
- `coverage_note` renders as a persistent honesty banner on the Deck view — this is the
  "limited free coverage" surface `CHECKLIST.md` §8 requires, and it must be visible in
  the product, not only in the deck.
- `partial_sections` renders as a loud partial-result banner (loud-failures rule).
- **Add to company queue**: `vendors` facts carrying `stats.type='player'` already hold
  `name`, `domain`, `tier`, `why`. Surface them as a list with a button that inserts a
  `companies` row and enqueues an enrich job. Market research doubles as company-pipeline
  sourcing (`templates/README.md` slide 8, per Eric 2026-07-21) and this costs one query
  and one button because the shape was designed in.

## 9. Cloud-agent alignment

Everything the cloud analysis concluded for companies holds here, more strongly:

- **One source of truth.** Local `claude -p` and the self-hosted Agent SDK load the *same*
  `market-jumpstart` skill files with the same `sections=` contract. Only the orchestration
  differs, and that is runner-side either way.
- **Nine independent bounded calls** are close to an ideal Batch API workload (−50% in/out
  on an async job nobody watches), and the scout output + skill files are a natural shared
  **prompt-cache prefix** across all nine (0.1× on hits).
- **Container needs**: Node + `claude`/Agent SDK + Python with `python-pptx`, `openpyxl`,
  `lxml`, `Pillow`. No LibreOffice. Network egress for logo fetching. This is a real
  difference from the company path, which needed nothing beyond Node — worth knowing
  before sizing an image.
- Enrichment runs long (a nine-node market run is longer than a company run), so the same
  conclusion applies: a real long-running worker host, never a serverless function.

## 10. Cost (rough, per market job)

| | Research | Generate | Total |
|---|---|---|---|
| Shape | scout + 9 capped nodes + code gate + targeted skeptic + rank | ~10 bounded slide-group calls, charts assembled in code | |
| Typical | ~$2.5–5 | ~$0.5–1.5 | **~$3–6.5** |
| With Batch | ~$1.3–2.5 | ~$0.3–0.8 | **~$1.6–3.3** |

Higher than a company brief because a market assessment is a bigger artifact — nine
sections and a 15-slide deck versus six sections and two pages. Bounded, though: every
node has a fetch cap and a timeout, so there is no runaway case. Order-of-magnitude
numbers; verify against real runs.

## 11. Deliberately NOT building

- **A second merge / verify implementation** — extend `runner/lib/topic-graph.mjs`
  (§5, §6). It is already generic and already unit-tested; a market-only copy would
  fork the one piece of this system that must not drift.
- **A separate `market_facts` table tree** — reuse `facts`/`sources` (§4) and inherit the
  review gate.
- **A JS port of `fill_deck.py`** — the worker builds and stores the file (§7).
- **3-vote verification on every fact** — code gate first, single targeted skeptic second
  (§6).
- **A `markets` list rewrite now** — `lib/markets-data.ts` sample data keeps rendering
  until the table lands, exactly as `BUILD.md` says.
- **Deriving anything to fill a slot.** No parent-market percentages, no interpolated
  chart years, no invented share splits. The gap is the finding.

## 12. Open questions / risks

1. **The size chart may usually be thin.** Slide 6's chart is designed for 3 series × up
   to 10 years = 30 values. Free sources rarely publish a per-category time series for a
   narrow sub-market. Under the cite-only rule the honest output is often one series of
   two or three points. **Decide before the first real run** whether that is acceptable, or
   whether the chart should be re-designed for the data that actually exists (e.g. a
   base-year + forecast-year pair with the CAGR called out). This is the single biggest
   product risk in the pipeline and it is a design decision, not a research problem.
2. **Two sections still need Dad's input** (`TASK.md`): his 2 example assessments, and one
   test sub-market to grade a dry run against. The skill can be graded without them, but
   the slot structure can't be validated.
3. **Section-slug collision** (`segmentation`, `regulatory` on both parents) — safe at the
   constraint level, unsafe in any query that forgets the parent filter. Worth a test.
4. **Skeptic false-drops on share figures** — the human gate is the backstop; prefer
   downgrade to drop.
5. **Nine nodes × per-user runners**: a market job occupies far more of a user's local
   quota than a company job. May need a per-user concurrency rule, or to be the first
   thing the paid cloud tier takes over.
6. **`categories` chosen badly by the scout** desynchronizes every downstream slide, and
   nothing downstream can fix it (a topic node is explicitly forbidden from renaming
   them). If this bites, the fix is a cheap human confirm of the three names between
   scout and fan-out — the same review-gate philosophy, one step earlier.
