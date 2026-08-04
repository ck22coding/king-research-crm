#!/usr/bin/env python3
"""Build a full sample fill-spec (US Ambulatory Surgery Centers) for pipeline testing.

Usage: python3 make_sample_spec.py out_spec.json
Key slides get realistic values; every remaining token gets short readable sample
text so render QA can check box fit. Numbers are plausible but invented — this is
a pipeline test fixture, not research output.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from make_spec_skeleton import build_skeleton  # noqa: E402
from fill_deck import DEFAULT_TEMPLATE  # noqa: E402

REAL = {
    "MARKET_NAME": "Ambulatory Surgery Centers",
    "GEOGRAPHY": "US",
    "MARKET_TRAJECTORY": "growing and consolidating",
    "CUSTOMER_ORG_TYPE": "the surgery center",
    "CATEGORY_1_NAME": "Hospital-Affiliated ASCs",
    "CATEGORY_2_NAME": "Physician-Owned ASCs",
    "CATEGORY_3_NAME": "Corporate-Chain ASCs",
    "P1": "USPI", "P2": "SCA Health", "P3": "Surgery Partners", "P4": "AmSurg",
    "CAGR_TOP": "6.3%", "CAGR_MID": "5.5%", "CAGR_BOTTOM": "7.1%",
    "VALUE_UNIT_LABEL": "$ Billions",
    "ECOSYSTEM_TIER_1_NAME": "Regulators & Accreditors",
    "ECOSYSTEM_TIER_2_NAME": "Professional Associations",
    "ECOSYSTEM_TIER_3_NAME": "Surgery Centers & Clinicians",
    "ECOSYSTEM_TIER_4_NAME": "Commercial Vendors",
    "OPPORTUNITY_1_NAME": "Higher-Acuity Migration",
    "OPPORTUNITY_2_NAME": "ASC Management Platforms",
    "OPPORTUNITY_3_NAME": "Anesthesia Staffing",
    "OPPORTUNITY_4_NAME": "Payer Partnerships",
    "OPPORTUNITY_5_NAME": "Supply-Chain Consolidation",
    "MARKET_DEFINITION_QUOTE": "\"Distinct entities that operate exclusively to provide surgical services to patients not requiring hospitalization\" (CMS).",
    "EXEC_MARKET_DEFINITION": "Freestanding outpatient facilities performing same-day surgical care; roughly 6,300 Medicare-certified centers operate in the US.",
    "MARKET_ACTIVITY_TAKEAWAY": "Hospital systems, payers, and PE-backed chains are all consolidating a still-fragmented ASC base.",
    "QUALITY_DESIGNATION_NOTE": "Medicare certification and AAAHC/TJC accreditation apply across categories.",
}
ACQ = [
    ("Tenet Healthcare", "SurgCenter Development", "Dec 2021"),
    ("Optum", "Surgical Care Affiliates", "Jan 2020"),
    ("TPG & Welsh Carson", "United Surgical Partners", "Jun 2021"),
    ("Surgery Partners", "Great Falls Clinic ASC", "Mar 2022"),
    ("HCA Healthcare", "MD Now Surgical Suites", "Sep 2022"),
    ("Cano Health", "Valley Surgical Group", "Feb 2023"),
    ("USPI", "Baylor ASC Network", "Nov 2023"),
    ("KKR", "Ambulatory Surgical Centers of America", "May 2024"),
    ("Optum", "Kelsey-Seybold ASCs", "Aug 2025"),
    ("Bain Capital", "Surgery Center Holdings", "Apr 2026"),
]

def humanize(key):
    return " ".join(key.lower().split("_")).capitalize() + " (sample)"

def main():
    out = Path(sys.argv[1])
    spec = build_skeleton(DEFAULT_TEMPLATE)

    for i, (acq, tgt, date) in enumerate(ACQ, start=1):
        REAL[f"ACQUISITION_{i}_ACQUIRER"] = acq
        REAL[f"ACQUISITION_{i}_TARGET"] = tgt
        REAL[f"DATE_{i}"] = date
        REAL[f"THEME_{i}"] = ["Payer entry", "PE roll-ups", "Higher acuity", "Regional density",
                              "Vertical integration", "Specialty focus", "Health-system JVs",
                              "Anesthesia access", "Tech platforms", "Scale economics"][i - 1]
    for i, y in enumerate(range(2020, 2027), start=1):
        REAL[f"YEAR_{i}"] = str(y)

    for k in spec["tokens"]:
        spec["tokens"][k] = REAL.get(k, humanize(k))
    for n, d in spec["per_slide"].items():
        for k in d:
            d[k] = ("Grand View Research (2025); MedPAC Report to Congress (2025); "
                    "Definitive Healthcare (2024)" if k == "SOURCE_CITATIONS"
                    else f"Sample speaker notes for slide {n}.")

    spec["charts"]["market_size"] = {
        "years": list(range(2019, 2029)),
        "series": {
            "CATEGORY_1_NAME": [18.2, 19.1, 20.3, 21.6, 23.0, 24.5, 26.1, 27.8, 29.6, 31.5],
            "CATEGORY_2_NAME": [14.1, 14.7, 15.5, 16.3, 17.2, 18.1, 19.1, 20.2, 21.4, 22.8],
            "CATEGORY_3_NAME": [9.3, 10.1, 11.0, 12.0, 13.1, 14.3, 15.6, 16.4, 17.1, 17.9],
        },
    }
    spec["charts"]["market_share"] = {"P1": 18, "P2": 15, "P3": 8, "P4": 4, "OTHER": 55}
    spec["logos"] = {
        "manifest": "logos/manifest.json",
        "tier1": ["CMS", "AHRQ", "The Joint Commission", "AAAHC"],
        "tier2": ["ASCA", "AORN", "Leapfrog Group"],
        "tier3": [],
        "tier4": ["SCA Health", "USPI", "Surgery Partners", "AmSurg", "HST Pathways",
                  "Surgical Information Systems", "Epic", "Oracle Health", "R1 RCM",
                  "Waystar", "Medline", "Cardinal Health"],
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(spec, indent=2))
    print(f"wrote {out} ({len(spec['tokens'])} tokens)")

if __name__ == "__main__":
    main()
