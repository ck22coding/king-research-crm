# Deck Assembly Pipeline — zero manual steps per deck

Turns `templates/market-assessment-template.pptx` + a JSON fill-spec into a
finished market-assessment deck. Everything the old README listed as a "manual
step each reuse" (logo swapping, chart numbers, timeline pairing) is scripted.

```
research output                    scripts                       deck
───────────────                    ───────                      ─────
companies.json  ──►  fetch_logos.py  ──►  logos/ + manifest.json
                                                    │
spec.json  ─────────────────►  fill_deck.py  ───────┴──►  out.pptx (validated)
```

## Scripts

| Script | What it does |
|---|---|
| `make_spec_skeleton.py` | Scans the template and emits an empty spec — the contract the research pipeline must fill (266 tokens + per-slide sources/notes + chart data + logo tiers). |
| `fetch_logos.py companies.json out/` | Fetches a PNG logo per company: logo.dev (if `LOGO_DEV_TOKEN` set) → Wikipedia (logo-named page images only) → apistemic (generic letter-tiles auto-rejected by size) → DuckDuckGo → Google favicons. Trims borders, writes `manifest.json`. |
| `fill_deck.py spec.json -o out.pptx` | The whole fill: chart XML + embedded Excel workbooks, slide-8 logo bands, slide-12 timeline, every `{{TOKEN}}` (slides, notes, charts, SmartArt). Aborts loudly before writing if anything required is missing; rescans the saved file for leftovers. |
| `patch_template.py` | One-time template improvements (idempotent; archives to `templates/_archive/` first). Already applied — rerunning prints "nothing to do". |
| `test_pipeline.sh` | End-to-end self-check on the ASC sample fixture: logos → spec → fill → render. |

## What fill_deck.py automates (was manual)

- **Slide 6 charts**: rewrites cached values, year categories, and cell ranges in
  both charts — axes auto-rescale, series colors/formatting preserved — AND
  rewrites the two embedded Excel workbooks so "Edit Data" shows the real
  numbers, not the source deck's registries data.
- **Slide 8 logos**: clears each tier row-band and lays fetched logos out in
  centered rows (equal-area sizing so icons and wordmarks match visually).
  A company with no fetchable logo gets a clean bordered name tile — the deck
  never ships another market's logos and never has a hole. Tier 3 keeps the
  template's generic end-user icons unless tier-3 logos are supplied.
- **Slide 12 timeline**: acquisitions are auto-assigned to cards in date order
  (left→right), and each card's connector is re-aimed so its line lands on the
  chevron matching the deal's year (slot 10's missing connector is cloned).
  Validates every date falls inside the YEAR_1–YEAR_7 window.

## Escape hatches (data-level, never deck-level)

If render QA shows a wrong/generic logo, fix `companies.json` and rerun:
- `"wikipedia": "Exact Page Title"` — point at the right Wikipedia page
- `"source": "duckduckgo"` — pin one fetcher
- `"logo_url": "https://..."` — supply the exact image

## Known limits

- Logo quality is source-dependent; a few companies land on favicons or name
  tiles. The render QA pass catches these; fix via the escape hatches above.
- Values for the market-size chart are plotted as given — supply them in the
  unit named by `VALUE_UNIT_LABEL` (e.g. all in $B).
- Long token values can overflow small template boxes (they shrink only where
  the template has autofit). Keep values in the size spirit of the token
  descriptions in `templates/README.md`.
- Rendering QA uses LibreOffice; open the final deck in PowerPoint once per
  engagement for a fidelity check (fonts, SmartArt).

## Sample fixture

`sample/companies.json` + `sample/make_sample_spec.py` build a full US
Ambulatory Surgery Centers test deck (invented but plausible numbers) —
run `./test_pipeline.sh` and eyeball `build/render/slide-{06,08,12}.jpg`.
