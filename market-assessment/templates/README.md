# Market Assessment Template — Mapping Doc

This documents `market-assessment-template.pptx`: a 15-slide, market-agnostic
version of the registries Market Assessment example. Every placeholder is
written as `{{TOKEN}}` or `{{TOKEN: description}}` directly in the slide,
table cell, or chart series/value it belongs to.

Global placeholder used throughout the deck: **`{{MARKET_NAME}}`** — the name
of the market being assessed (e.g. "Ambulatory Surgery Centers"). It appears
on slides 1, 2, 3, 4, 5, 6, 7 (divider), 8, 9, 11 (divider), 14, and in
chart 1's title. Set it once, consistently, everywhere.

Also global: **`{{SOURCE_CITATIONS: list of research sources used}}`** appears
on slides 3, 5, 6, 8, 9, 12 — each occurrence is independent (different
sources per slide), but same placeholder name/format. The static label
("Sources: " / "Source: " on slide 8) is already in the slide text — fill only
the citation list itself, don't repeat the label.

Slides 1, 3–10, 12, 13, and 14 carry a **`{{SPEAKER_NOTES: optional talking
points for this slide}}`** placeholder in the Notes pane; slides 2, 11, and 15
(divider/conclusion slides) have no notes placeholder.

---

## Research priority key

- 🔴 **Stat** — needs a researched number/fact (market size, CAGR, share %, deal value, date)
- 🟡 **Research** — needs a researched but qualitative fact (a real competitor name, a real title, a real pain point from interviews/secondary research)
- 🟢 **Framework** — can often be drafted from judgment/synthesis once the market is understood, doesn't require a new primary stat

---

## Slide 1 — Executive Summary

Purpose: 3-paragraph summary of the whole assessment (market definition, ecosystem/vendor landscape, opportunities). Fill this **last**, after the rest of the deck is drafted.

**Structured scaffold (2026-07-21):** the three paragraphs are no longer free-form.
Fixed sentences (mirroring the source deck's phrasing) are static text in the slide;
only the variable spans are tokens. Keep the scaffold sentences verbatim, fill only
the tokens, and re-read each sentence after filling to confirm it still reads
naturally. Body text is **plain weight — no bold** (matches the source deck).

| Placeholder | Expected content | Priority |
|---|---|---|
| `{{EXEC_MARKET_DEFINITION}}` | 1-2 sentences — what the term covers, its breadth, a scale fact | 🟡 |
| `{{CATEGORY_1_NAME}}` `{{CATEGORY_2_NAME}}` `{{CATEGORY_3_NAME}}` | Same 3 names as slides 4 & 6 | 🟢 |
| `{{MARKET_TRAJECTORY}}` | Short phrase, e.g. "growing, but fragmented" | 🟢 |
| `{{ECOSYSTEM_PLAYERS_LIST}}` | The four slide-8 tier names, comma-separated | 🟢 |
| `{{CUSTOMER_ORG_TYPE}}` | Same value as slide 9's title token (article/plural form — see slide 9's grammar constraint) | 🟢 |
| `{{BUYER_ROLES_SENTENCE}}` | A clause completing "Within {{CUSTOMER_ORG_TYPE}}, …" — starts lowercase, ends with a period; decider/payer vs. day-to-day roles (slide-9 personas) | 🟢 |
| `{{PROCESS_VARIATION_DRIVERS}}` | What makes the process differ, e.g. "the organization and category type" | 🟢 |
| `{{CORE_PROCESS_ESSENCE}}` | The fundamental activity the market is built on | 🟢 |
| `{{VENDOR_LANDSCAPE_SENTENCE}}` | 1-2 sentences — vendor segmentation + consolidation trend (slides 6 & 12) | 🟢 |
| `{{OPPORTUNITY_1_NAME}}` … `{{OPPORTUNITY_5_NAME}}` | Same 5 names as slide 14 — verbatim reuse | 🟢 |

## Slide 2 — Section divider: "{{MARKET_NAME}} Market / Definition and Overview"

Blue divider slide. Only placeholder is `{{MARKET_NAME}}`. No research needed beyond confirming market name.

## Slide 3 — Broad definition of the market

Purpose: define the market, its goal, why it's growing, and its key uses. Left column = 3 stacked Q&A tabs; right column = "Key Uses" bullet list; footer = sources.

| Placeholder | Expected content | Priority |
|---|---|---|
| `{{MARKET_DEFINITION_QUOTE}}` | 1-2 sentence formal definition, ideally quoted from an authoritative source (e.g. a standards body, trade association) | 🟡 |
| `{{MARKET_GOAL}}` | 2-3 sentences on the purpose/impact of the market | 🟢 |
| `{{MARKET_GROWTH_DRIVERS}}` | 2-3 sentences on why the market is growing — demand drivers, regulatory/policy tailwinds, technology shifts; include a growth stat (CAGR or size trend) if available | 🟡 |
| `{{KEY_USE_1}}` … `{{KEY_USE_11}}` | 11 short phrases, each a distinct use case/purpose for the market | 🟢 |
| `{{SOURCE_CITATIONS}}` | List of sources used on this slide | 🟡 |

Note: tab headers ("What is it?", "What is the goal?", "Why is it growing?") are static text, not placeholders — they were shortened from the original ("What is a registry?" etc.) so the boxes don't overflow; the market name is already established by the slide title, so it isn't repeated in each tab.

## Slide 4 — Market bucketed into three categories (TABLE)

Purpose: define the market's 3 major sub-segments/categories and compare them across 5 attributes. **Table structure preserved exactly**: 6 rows × 4 columns, same row labels, same bullet counts per cell.

| Placeholder | Expected content | Priority |
|---|---|---|
| `{{CATEGORY_1_NAME}}`, `{{CATEGORY_2_NAME}}`, `{{CATEGORY_3_NAME}}` | The 3 category/segment names (column headers) — used again on slide 6's chart | 🟢 |
| `{{CATEGORY_1_TYPE_1..2}}`, `{{CATEGORY_2_TYPE_1..5}}`, `{{CATEGORY_3_TYPE_1..7}}` | Sub-types within each category (bullet list, same count as source) | 🟡 |
| `{{CATEGORY_1_EXAMPLES}}`, `{{CATEGORY_2_EXAMPLE_1..3}}`, `{{CATEGORY_3_EXAMPLE_1..5}}` | Most common/well-known named examples per category | 🟡 |
| `{{CATEGORY_1_OWNER}}`, `{{CATEGORY_2_OWNER_1..3}}`, `{{CATEGORY_3_OWNER_1..3}}` | Who typically owns/runs this category | 🟡 |
| `{{CATEGORY_1_REQUIRED: Yes/No}}`, `{{CATEGORY_2_REQUIRED}}`, `{{CATEGORY_3_REQUIRED: Yes/No/conditional}}` | Whether participation is mandatory | 🟡 |
| `{{CATEGORY_1_BENEFIT_1}}`, `{{CATEGORY_2_BENEFIT_1..5}}`, `{{CATEGORY_3_BENEFIT_1..3}}` | Benefits of participation, bullet list | 🟢 |
| `{{QUALITY_DESIGNATION_NOTE}}` | 1 sentence noting any quality/compliance designation applicable to some categories (banner below the table) | 🟡 |

**Known pre-existing layout note** (not introduced by this template, present identically in the read-only source deck): the title's second line sits close to the table's header row, and the last row sits close to the bottom slide edge. Left as-is per "preserve original formatting."

## Slide 5 — Challenges in the market

Purpose: 4 challenge themes, each with a header + up to 5 supporting details.

| Placeholder | Expected content | Priority |
|---|---|---|
| `{{CHALLENGE_1_HEADER}}` … `{{CHALLENGE_4_HEADER}}` | Short phrase naming each challenge theme | 🟢 |
| `{{CHALLENGE_1_DETAIL_1..5}}`, `{{CHALLENGE_2_DETAIL_1..5}}`, `{{CHALLENGE_3_DETAIL_1..5}}` | 5 supporting bullets each | 🟡 |
| `{{CHALLENGE_4_DETAIL_1..3}}` | 3 supporting bullets (this card has fewer than the others) | 🟡 |
| `{{CHALLENGES_SUMMARY}}` | 1 sentence synthesizing overall difficulty/cost | 🟢 |
| `{{SOURCE_CITATIONS}}` | Sources for this slide | 🟡 |

## Slide 6 — Market size & growth rate (CHARTS — highest priority slide)

Purpose: the client called the equivalent slide "super important." Contains **two real charts** (not images) plus a 4-column market-composition breakdown.

**Chart 1 — line chart, "{{GEOGRAPHY}}: {{MARKET_NAME}} Market Size (Revenue and Forecast)"**
Same structure as source: 3 series × 10 yearly categories (2018–2027, kept as sample axis labels — update the year range to match your engagement's forecast window). Series currently hold clean round placeholder numbers (e.g. 100→280, 50→122, 20→56) purely so the chart previews its shape; replace all 30 values with real figures.

| Placeholder | Expected content | Priority |
|---|---|---|
| `{{GEOGRAPHY}}` | Geography scope, e.g. "US", "Global" | 🟡 |
| `{{CATEGORY_1_NAME}}`, `{{CATEGORY_2_NAME}}`, `{{CATEGORY_3_NAME}}` | Same 3 category names as slide 4 — series names in the chart legend | 🟢 |
| 30 numeric values in the chart (not text placeholders — see chart XML) | Revenue/size per category per year | 🔴 |
| `{{CAGR_TOP}}`, `{{CAGR_MID}}`, `{{CAGR_BOTTOM}}` | CAGR % for the series ending highest/middle/lowest on the chart (kept short — box is small; match to the correct line visually) | 🔴 |

**Chart 2 — stacked bar, "Market Share (%)"**

| Placeholder | Expected content | Priority |
|---|---|---|
| "Other Players" (static, not a placeholder) | The residual/other-vendors bucket — kept as a generic label | — |
| `{{P1}}` … `{{P4}}` (chart legend/series names) | 4 named top competitors (kept short to avoid legend wrapping — full name goes here) | 🔴 |
| 5 numeric share values (in chart XML, currently 60/15/10/8/7, sums to 100) | Market share % per player + "Other Players" | 🔴 |

**Supporting text on slide 6:**

| Placeholder | Expected content | Priority |
|---|---|---|
| `{{BUYER_SEGMENT_1..4}}` | Who buys/uses market offerings (e.g. Providers, Payers) | 🟢 |
| `{{SOFTWARE_CATEGORY_1..6}}` | Software product categories sold into this market | 🟡 |
| `{{SOLUTION_CATEGORY_1..6}}` | Services/solution categories sold into this market | 🟡 |
| `{{MARKET_TREND_1..3}}` | Delivery/business-model trends (e.g. cloud vs. on-prem) | 🟡 |
| `{{HISTORICAL_CONTEXT_NOTE}}` | Optional: how this estimate compares to a prior internal analysis, if any — the static "Looking Back: " label is already in the slide | 🟢 |
| `{{SOURCE_CITATIONS}}` | Sources for the market-sizing and market-share data | 🟡 |

## Slide 7 — Section divider: "{{MARKET_NAME}} / Key Players and Processes"

Only placeholder is `{{MARKET_NAME}}`.

## Slide 8 — Key players in the ecosystem

Purpose: 4-tier ecosystem map (Regulatory/Broader Ecosystem → Thought-Leader Partners → End-Users → Commercial Partners), each tier with a name + description, plus example logos per tier.

| Placeholder | Expected content | Priority |
|---|---|---|
| `{{ECOSYSTEM_TIER_1_NAME}}` … `{{ECOSYSTEM_TIER_4_NAME}}` | Short name for each ecosystem tier | 🟢 |
| `{{ECOSYSTEM_TIER_1_DESCRIPTION}}` … `{{ECOSYSTEM_TIER_4_DESCRIPTION}}` | 1 sentence (or short phrase for tier 3) describing that tier's role | 🟢 |
| `{{SOURCE_CITATIONS}}` | Sources / framework attribution | 🟡 |

**Known limitation:** this slide retains ~30 real vendor/agency **logo images** (CMS, AHRQ, The Joint Commission, Epic, Cerner, IBM, IQVIA, Optum, ArborMetrix, etc.) from the source deck. These are genuine picture files, not text, so they could not be turned into `{{PLACEHOLDER}}` tokens — swapping them for a different market's real logos is a **manual step** each time this template is reused. Image position/size/count is preserved so the layout stays intact; only the actual logo graphics need replacing.

**Company-queue feed (per Eric, 2026-07-21):** the companies identified while researching this slide (and the market generally) are candidates for the CRM's **company analysis queue**. When filling this slide, also output the list of identified companies (name + which tier + why they matter) so they can be enqueued for individual company reports — market research doubles as company-pipeline sourcing.

## Slide 9 — Key players' unique/overlapping needs

Purpose: 2 personas (Purchaser / User) × 3 attribute columns (Titles / Pain Points / Wants), plus a "shared" band where the two personas overlap.

| Placeholder | Expected content | Priority |
|---|---|---|
| `{{CUSTOMER_ORG_TYPE: e.g. the hospital}}` | The type of customer organization (in the title). Grammar constraint: the value must read naturally after both "Key players in X have…" (this slide) and "Within X," (slide 1) — use an article or plural ("the hospital", "provider organizations"), never a bare singular ("hospital") | 🟢 |
| `{{PURCHASER_TITLE_1..6}}` | 6 job titles for the purchaser persona | 🟡 |
| `{{USER_TITLE_1..5}}` | 5 job titles for the end-user persona | 🟡 |
| `{{MARKET_NAME}}` | Used inside the "Target {{MARKET_NAME}} User" persona label | 🟢 |
| `{{PURCHASER_PAIN_1..4}}`, `{{PURCHASER_WANT_1..3}}` | Purchaser pain points / wants | 🟡 |
| `{{USER_PAIN_1..6}}`, `{{USER_WANT_1..3}}` | End-user pain points / wants | 🟡 |
| `{{SHARED_PAIN_1..2}}`, `{{SHARED_WANT_1..3}}` | Pain points/wants common to both personas | 🟡 |
| `{{SOURCE_CITATIONS}}` | Sources (e.g. empathy-map workshop, interviews) | 🟡 |

Titles/Pain Points/Wants column headers are static (generic), not placeholders.

**If research finds NO shared pains/wants (per Eric, 2026-07-21):** the diagonal-hatched
"shared" band assumes overlap between the two personas. The fill-time question is
explicitly "are there shared pains?". If genuinely none surface, do NOT invent overlap —
fill `{{SHARED_PAIN_1}}` with "No significant shared pain points identified — needs
diverge by persona", leave the remaining shared tokens as short per-persona contrasts,
and flag it in the speaker notes so a human decides whether to redesign the slide for
that engagement. (Shared pains are expected in most markets; this is the fallback.)

## Slide 10 — Costs, motivations, and pain points vary by process (TABLE)

Purpose: 3 alternative end-to-end processes, compared across cost/motivations/pain points. **Table structure preserved**: 4 rows × 4 columns.

| Placeholder | Expected content | Priority |
|---|---|---|
| `{{PROCESS_1_NAME: e.g. Process A}}`, `{{PROCESS_2_NAME}}`, `{{PROCESS_3_NAME}}` | Name/label for each process variant | 🟢 |
| `{{PROCESS_1_COST_1..2}}`, `{{PROCESS_2_COST_1..2}}`, `{{PROCESS_3_COST_1..4}}` | Pricing model / cost bullets per process | 🔴 |
| `{{PROCESS_1_MOTIVATION_1..3}}`, `{{PROCESS_2_MOTIVATION_1..5}}`, `{{PROCESS_3_MOTIVATION_1..5}}` | Why a customer would choose this process | 🟢 |
| `{{PROCESS_1_PAIN_1..6}}`, `{{PROCESS_2_PAIN_1..3}}`, `{{PROCESS_3_PAIN_1..7}}` | Pain points of this process | 🟢 |

Column headers (Pricing Model/Costs, Motivations, Pain Points) are static.

## Slide 11 — Section divider: "{{MARKET_NAME}} Market / Market Activity — Acquisitions & Funding"

Retitled per brief (was "Healthcare IT Vendors" — its section now only holds the acquisitions slide). Only placeholder is `{{MARKET_NAME}}`.

## Slide 12 — Acquisitions have been occurring with frequency

Purpose: M&A timeline (originally 2016–2022, kept as sample axis range — update to match your market's real M&A history) with 10 acquisition entries and a running list of consolidation themes.

**Known limitation:** in the source deck, each of the 10 acquisition "cards" was a screenshot **image** of a press-release headline, not editable text. These have been rebuilt as real text boxes (same position/size/shadow styling) so they could carry placeholders.

| Placeholder | Expected content | Priority |
|---|---|---|
| `{{ACQUISITION_1_ACQUIRER}}` … `{{ACQUISITION_10_ACQUIRER}}` | Acquiring company name (10 entries) | 🔴 |
| `{{ACQUISITION_1_TARGET}}` … `{{ACQUISITION_10_TARGET}}` | Acquired company name (10 entries) | 🔴 |
| `{{DATE_1}}` … `{{DATE_10}}` | Month + year of each deal (kept short — box is small; format "Mon YYYY") | 🔴 |
| `{{THEME_1}}` … `{{THEME_10}}` | Recurring themes across the acquisitions (e.g. "Machine learning") — short token name so the panel's 10 bullets fit one line each; keep filled themes to ~2 words | 🟡 |
| `{{MARKET_ACTIVITY_TAKEAWAY}}` | 1 sentence synthesizing the consolidation trend | 🟢 |
| `{{SOURCE_CITATIONS}}` | Sources / links for the acquisition data | 🟡 |

Note: deal **value** was in the client's example placeholder list but the source slide's headlines didn't consistently disclose it. If you have a disclosed value for a given deal, append it in parentheses after the target, e.g. `{{ACQUISITION_1_ACQUIRER}} acquires {{ACQUISITION_1_TARGET}} ($X.XM)` — optional, not a separate token, to keep the small box from overflowing.

`{{DATE_N}}` ↔ acquisition entry N (`{{ACQUISITION_N_ACQUIRER}}`/`{{ACQUISITION_N_TARGET}}`) pairing was assigned by matching each date label's position to its nearest headline box; double-check the pairing visually against the timeline dot/connector before publishing.

**Timeline years are now tokens (2026-07-21):** the 7 chevrons are `{{YEAR_1}}` …
`{{YEAR_7}}` (SmartArt). Fill chronologically left→right, and **`{{YEAR_7}}` must be the
current or previous year** (per Eric) — anchor the window to the present, don't copy the
market's historical M&A span verbatim. Every `{{DATE_N}}` must fall inside the
`{{YEAR_1}}`–`{{YEAR_7}}` range, and acquisition entry N's headline box + date label must
sit under the chevron matching its date. Note: these tokens live inside SmartArt diagram
XML, so plain-text extractors (markitdown etc.) won't list them — verify them by
rendering or by reading `ppt/diagrams/data1.xml`/`drawing1.xml`.

## Slide 13 — Section divider: "Market Opportunities and Size / Discussion"

No market-specific placeholders — this divider's wording was already generic.

## Slide 14 — Opportunities in the market

Purpose: 5 opportunity themes, each with a name, a discussion-prompt question, and a rationale.

| Placeholder | Expected content | Priority |
|---|---|---|
| `{{OPPORTUNITY_1_NAME}}` … `{{OPPORTUNITY_5_NAME}}` | Short name for the opportunity theme (all 5 header boxes take a single token; a longer name simply wraps inside the box) | 🟢 |
| `{{OPPORTUNITY_1_QUESTION}}` … `{{OPPORTUNITY_5_QUESTION}}` | Discussion prompt/question for leadership | 🟢 |
| `{{OPPORTUNITY_1_RATIONALE}}` … `{{OPPORTUNITY_5_RATIONALE}}` | 1 sentence rationale for why this is an opportunity | 🟢 |

**Opportunity research seeds:** before drafting this slide, consult
`../opportunity-themes.md` — a running list of candidate opportunity themes (ML,
automation, partnerships, …) to *research* for the market at hand, not to copy in
blindly. Research each plausible theme, keep what the evidence supports, and append any
new theme this engagement surfaces back to that file. The 5 names chosen here are reused
verbatim on slide 1's closing sentence.

## Slide 15 — Conclusion

| Placeholder | Expected content | Priority |
|---|---|---|
| `{{CONCLUSION_1}}` | 1 sentence — the market landscape takeaway | 🟢 |
| `{{CONCLUSION_2}}` | 1 sentence — the customer need takeaway | 🟢 |
| `{{CONCLUSION_3}}` | 1 sentence — the recommended path forward | 🟢 |

---

## Cross-slide consistency checklist (fill once, reuse everywhere)

- `{{MARKET_NAME}}` — same string everywhere (slides 1, 2–9, 11, 14; chart 1)
- `{{CATEGORY_1_NAME}}` / `{{CATEGORY_2_NAME}}` / `{{CATEGORY_3_NAME}}` — same 3 names on slides 1, 4 (table headers), and 6 (chart 1 series/legend)
- `{{OPPORTUNITY_1_NAME}}` … `{{OPPORTUNITY_5_NAME}}` — same 5 names on slide 1 (closing sentence) and slide 14 (header boxes)
- `{{CUSTOMER_ORG_TYPE}}` — same value on slide 1 and slide 9
- `{{GEOGRAPHY}}` — used once (chart 1 title) but worth deciding early since it affects framing throughout
- `{{YEAR_7}}` (slide 12) — must be the current or previous year; all `{{DATE_N}}` values fall within `{{YEAR_1}}`–`{{YEAR_7}}`

## Expected render artifacts in the UNFILLED template (fixed by filling, not defects)

- Long `{{TOKEN}}` names wrap mid-word in small boxes (slide 6 CAGR callouts and Trends column, slide 8 ring labels, slide 9 persona box). Real values ("12.3%", short trend phrases) fit the way the original content did.
- `{{MARKET_NAME}}` is longer than most real market names' shortest form, so some titles wrap to 2 lines until filled (slides 2, 3, 6, 11). Slide 6's title has shrink-on-overflow enabled so even a long filled name cannot collide with the chart panel.
- Slide 5's challenge columns are vertically centered (matching the source deck), so the 3-bullet column 4 shows a top gap while placeholder text is short.

## Fix log — 2026-07-22 pipeline QA pass

- Slide 6: the hardcoded "Millions" axis-unit text box is now
  `{{VALUE_UNIT_LABEL: e.g. $ Billions}}` — supply chart values in this unit.
- Slide 12: `{{DATE_N}}` boxes widened to 0.85" so "Mon YYYY" never wraps.
- Slide 14: "Rationale" header box widened (pre-existing mid-word wrap fixed).
- Slide 8: title now shrinks on overflow (matches slide 6) so long market
  names can't collide with the diagram panel.
- Pre-patch template archived at `_archive/market-assessment-template_2026-07-22.pptx`.

## Fix log — 2026-07-21 QA pass (vs the trimmed original)

- Slide 6: title now shrinks on overflow instead of touching the chart panel.
- Slide 8: tier-3 description hint shortened so it no longer crosses the divider line.
- Slide 12: date labels 6/7 and 8/9 were paired with the wrong acquisition boxes — swapped to match; theme tokens renamed `{{THEME_N}}` so the panel doesn't overflow.
- Slide 14: opportunity 4's two-line token pair merged into a single `{{OPPORTUNITY_4_NAME}}` so all 5 header boxes stay aligned.
- Slides 3, 5, 6, 8, 9, 12: restored static "Sources: " / "Source: " / "Looking Back: " labels that tokenization had swallowed.

## Manual steps per reuse: NONE (automated 2026-07-22)

The `../scripts/` assembly pipeline (see `../scripts/README.md`) automates
everything this section used to list as manual:

1. ~~Slide 8's ~30 vendor/agency logo images~~ — `fetch_logos.py` +
   `fill_deck.py` clear each tier band and lay out the new market's logos
   automatically (name-tile fallback when no logo is fetchable).
2. ~~Slide 12's year chevrons~~ — templated as `{{YEAR_1}}`–`{{YEAR_7}}`; and
   the connector dots are no longer fixed-position: `fill_deck.py` assigns
   acquisitions to cards in date order and re-aims every connector at the
   chevron matching its deal's year (the source deck's missing slot-10
   connector is cloned in).
3. ~~Chart 1's forecast years and all chart values~~ — `fill_deck.py` rewrites
   both charts' cached data AND their embedded Excel workbooks ("Edit Data"
   shows the real numbers). Axes auto-rescale; series formatting preserved.
4. **Speaker notes** — still authored per engagement, but filled through the
   spec's `per_slide` values, not by editing the deck.
5. **Slide 4's tight title/table layout** — inherited unchanged from the
   read-only source deck; cosmetic only.
