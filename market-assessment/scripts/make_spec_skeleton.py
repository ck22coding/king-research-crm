#!/usr/bin/env python3
"""Generate an empty fill-spec from whatever tokens the template actually contains.

Usage:
    python3 make_spec_skeleton.py [-o spec_skeleton.json] [--template path.pptx]

This is the contract between the research pipeline and fill_deck.py: research fills
in this JSON, fill_deck.py turns it into a finished deck. Slide-scoped tokens
(SOURCE_CITATIONS, SPEAKER_NOTES) go under "per_slide"; everything else is global.
"""
import argparse
import json
import re
import zipfile
from collections import defaultdict
from pathlib import Path

from fill_deck import DEFAULT_TEMPLATE, TOKEN_RE

PER_SLIDE_TOKENS = {"SOURCE_CITATIONS", "SPEAKER_NOTES"}


def scan(template):
    """Return ({token: [parts]}, {slide_number: [per-slide tokens]})."""
    tokens = defaultdict(set)
    per_slide = defaultdict(set)
    # chart/diagram parts belong to a slide; map them via each slide's rels
    part_slide = {}
    with zipfile.ZipFile(template) as z:
        for name in z.namelist():
            m = re.match(r"ppt/slides/_rels/slide(\d+)\.xml\.rels", name)
            if m:
                for tgt in re.findall(r'Target="\.\./((?:charts|diagrams|notesSlides)/[^"]+)"',
                                      z.read(name).decode()):
                    part_slide["ppt/" + tgt] = int(m.group(1))
        for name in z.namelist():
            if not name.endswith(".xml"):
                continue
            sm = re.match(r"ppt/slides/slide(\d+)\.xml", name)
            slide_no = int(sm.group(1)) if sm else part_slide.get(name)
            for m in TOKEN_RE.finditer(z.read(name).decode("utf-8", "ignore")):
                key = m.group(1)
                if key in PER_SLIDE_TOKENS and slide_no:
                    per_slide[slide_no].add(key)
                elif key not in PER_SLIDE_TOKENS:
                    tokens[key].add(name)
    return tokens, per_slide


def build_skeleton(template):
    tokens, per_slide = scan(template)
    return {
        "tokens": {k: "" for k in sorted(tokens)},
        "per_slide": {str(n): {k: "" for k in sorted(ks)}
                      for n, ks in sorted(per_slide.items())},
        "charts": {
            "market_size": {
                "years": [],
                "series": {"CATEGORY_1_NAME": [], "CATEGORY_2_NAME": [], "CATEGORY_3_NAME": []},
            },
            "market_share": {"P1": None, "P2": None, "P3": None, "P4": None, "OTHER": None},
        },
        "logos": {"manifest": "logos/manifest.json",
                  "tier1": [], "tier2": [], "tier3": [], "tier4": []},
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("-o", "--out", type=Path, default=Path("spec_skeleton.json"))
    ap.add_argument("--template", type=Path, default=DEFAULT_TEMPLATE)
    args = ap.parse_args()
    skel = build_skeleton(args.template)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(skel, indent=2))
    n_ps = sum(len(v) for v in skel["per_slide"].values())
    print(f"wrote {args.out}: {len(skel['tokens'])} global tokens, "
          f"{n_ps} per-slide values across {len(skel['per_slide'])} slides")


if __name__ == "__main__":
    main()
