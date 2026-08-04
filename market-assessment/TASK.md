# Market Assessment "Jumpstart"

**Status:** Output pivoted to **PowerPoint** (2026-07-17 review, BUILD.md §G) — `DESIGN.md`'s PDF plugin plan is superseded on the output side. Template built + QA'd (`templates/`, 15 slides). **Deck assembly pipeline built 2026-07-22** (`scripts/` — see its README): logos, charts, embedded workbooks, timeline, and all tokens fill from one JSON spec with zero manual deck steps. **Research skill built 2026-07-23** — `market-jumpstart`, a second plugin in the same marketplace repo as `company-preview` (`../company-preview/skill/plugins/market-jumpstart/`): 9 sections, diamond-shaped (`sections=scout` / per-section modes) so the runner can fan out per topic and a cloud agent can reuse the same files. The pipeline around it (migration, runner orchestration, web tab, deck assembly) is specced in `web/docs/specs/2026-07-23-market-assessment-pipeline.md`. Next: build that pipeline, then a Dad-graded dry run.
**Last updated:** 2026-07-23

## Definition

On-demand, occasional (not scheduled): someone calls Dad about a healthcare sub-market — e.g. revenue cycle management, prior authorization, denials management, acuity index — and he wants to hand back a jump-start market assessment fast.

**Output:** the players, market size (TAM), growth rate, and market structure for the sub-market. Every number comes from a cited third-party source — Dad doesn't calculate figures, he cites them ("this market is growing at 6% per <source>").

**Named "Jumpstart" deliberately** — it's a head start on an assessment, not a finished one.

## Known constraints (from kickoff call)

- **Review gate (Carter, 2026-07-23): the deck cannot be generated until every suggested source has been approved or denied.** Same dependency as the company-report PDF (shipped in `web/` — facts land as "suggested", Approve/Deny each, popup + server-side 409 explain the block). The market research pipeline must ship its sources through the same review flow before deck assembly runs — build this into the pipeline that produces the spec JSON, with a pop-up (or CLI equivalent) explaining what needs reviewing.
- Third-party sourcing is non-negotiable; no invented or derived numbers
- Dad used to have paid data sources (via school) but no longer — free/public sources only, so niche sub-markets may have thin coverage; the skill should say so rather than stretch
- Broad databases may not break out narrow sub-markets (e.g. parts of RCM) — expect manual judgment on scoping

## Inputs needed

- [ ] 2 example market assessments from Dad (asked — defines the section structure/format)
- [ ] One test sub-market Dad knows well, to grade a dry run against

## Plan

Superseded by `DESIGN.md`: Claude skill plugin (`SKILL.md` + swappable
`assets/template.md`), provisional template now, Dad's format swapped in when his
examples arrive, PDF output, dry run graded by Dad.
