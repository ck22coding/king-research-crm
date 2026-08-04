# Market Assessment "Jumpstart" — Design

**Date:** 2026-07-15
**Status:** Approved approach (B) — pending Carter's review of this doc
**Supersedes:** the "Plan once examples arrive" section of TASK.md

## What we're building

A Claude skill plugin Dad installs in his own Claude. When someone calls him about a
healthcare sub-market (RCM, prior authorization, denials management, acuity index, …),
he types the sub-market name and gets back a 3–5 page PDF "Jumpstart: [Sub-market]" —
a head start on a market assessment, deliberately not a finished one.

A UI may later wrap this skill (possibly together with company-preview). Nothing in
this design depends on that; the skill's input (sub-market name) and output (PDF) are
what a UI would call anyway.

## Plugin structure (approach B)

```
market-jumpstart/
├── SKILL.md            # research protocol, guardrails, PDF instructions
└── assets/
    └── template.md     # section structure of the deliverable — PROVISIONAL
```

- `SKILL.md` holds everything that makes the output trustworthy: intake, search
  protocol, citation rules, honesty rules.
- `assets/template.md` holds only the section structure and per-section guidance.
  It is provisional until Dad's 2 example assessments arrive; then we rewrite this
  one file to match his format and the protocol is untouched.

## Skill flow

1. **Intake** — Dad gives the sub-market name. If scope is ambiguous, the skill asks
   1–2 scoping questions max (e.g. "all of RCM or just denials management?").
2. **Research** — one web-search pass per template section. Free/public sources only
   (Dad no longer has paid database access).
3. **Draft** — fills the template with inline citations:
   "growing at 6.2% CAGR per Grand View Research, 2025".
4. **Output** — 3–5 page PDF titled "Jumpstart: [Sub-market]" with a Sources section
   listing every source with year and link.

## Provisional template (assets/template.md v0.2)

Full item-level detail in `CHECKLIST.md` — **approved 2026-07-15**; content is
locked, Dad's example assessments now only refine formatting.

1. **Market definition & scope** — what's in and out of this sub-market
2. **Market size** — TAM cited; conflicting estimates shown side by side (SAM dropped per approved checklist)
3. **Growth** — cited CAGR + forecast window; drivers and restraints
4. **Segmentation** — by product/service, end user, delivery model, geography
5. **Competitive landscape** — leaders / challengers / entrants; published shares;
   concentration when stated; recent M&A and funding
6. **Market dynamics** — maturity stage; pricing/business models; adoption rates
   when surveyed
7. **Regulatory snapshot** — rules and reforms shaping the market
8. **Sources** — every source: name, year, link

Explicitly skipped (Carter's call, 2026-07-15): HHI, Porter's Five Forces, PESTLE, SWOT.

## Guardrails (non-negotiable, live in SKILL.md)

- Every number carries source + year. No derived, averaged, or estimated figures —
  Dad cites, he doesn't calculate.
- Figures older than ~3 years are flagged as dated.
- Niche sub-markets that broad free databases don't break out get an honest
  "limited free coverage" note in that section instead of a stretched number.
- Conflicting figures from different sources are both shown, both cited — the skill
  never picks a winner silently.

## Testing

Dry run on one sub-market Dad knows well (still waiting on him to name it).
Dad grades the output. Iteration targets the research protocol and guardrails;
the template only changes when his examples arrive.

## Open items

- [ ] Dad's 2 example assessments → rewrite `assets/template.md` to his format
- [ ] Dad names a test sub-market → dry run + grading
- [ ] UI (maybe, later, possibly shared with company-preview) — out of scope here
