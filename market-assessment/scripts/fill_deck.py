#!/usr/bin/env python3
"""Fill the market-assessment template end-to-end: no manual deck steps.

Usage:
    python3 fill_deck.py spec.json -o out.pptx [--template path.pptx]

The spec (see make_spec_skeleton.py to generate an empty one):
{
  "tokens":    {"MARKET_NAME": "...", ...},          # global {{TOKEN}} values
  "per_slide": {"3": {"SOURCE_CITATIONS": "..."}},   # slide-scoped values (sources, notes)
  "charts": {
    "market_size":  {"years": [...10 ints...],
                     "series": {"CATEGORY_1_NAME": [...], "CATEGORY_2_NAME": [...],
                                "CATEGORY_3_NAME": [...]}},
    "market_share": {"P1": 18, "P2": 15, "P3": 8, "P4": 4, "OTHER": 55}
  },
  "logos": {"manifest": "logos/manifest.json",
            "tier1": ["CMS", ...], "tier2": [...], "tier3": [], "tier4": [...]}
}

What it does, in order:
  1. Chart surgery  — rewrites cached values, years, and cell ranges in both slide-6
     charts (axes auto-scale; series formatting untouched).
  2. Workbooks      — rewrites the two embedded Excel sheets so "Edit Data" shows
     the real numbers, not the source deck's.
  3. Logos          — clears each slide-8 tier band and lays out fetched logos in
     centered rows; companies without a logo get a styled name tile.
  4. Tokens         — replaces every {{TOKEN}} across slides, notes, charts, and
     SmartArt XML. Missing required tokens abort the run (loudly).
  5. Validation     — rescans the saved file for leftover tokens.
"""
import argparse
import io
import json
import re
import sys
import zipfile
from pathlib import Path

import openpyxl
from lxml import etree
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE, MSO_SHAPE_TYPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Emu, Inches, Pt

CNS = "http://schemas.openxmlformats.org/drawingml/2006/chart"
RNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
DEFAULT_TEMPLATE = Path(__file__).resolve().parent.parent / "templates" / "market-assessment-template.pptx"

TOKEN_RE = re.compile(r"\{\{\s*([A-Za-z0-9_]+)\s*(?::[^{}]*)?\}\}")
# tokens that may legitimately be left empty
OPTIONAL_TOKENS = {"SPEAKER_NOTES", "HISTORICAL_CONTEXT_NOTE"}

SLIDE8 = 8  # 1-based
# ponytail: band rectangles measured from the original template's 33 logo positions
# (inches: x0, y0, x1, y1). If slide 8's layout ever changes, re-measure these.
BANDS = {
    "tier1": (8.00, 1.95, 12.75, 2.70),
    "tier2": (8.00, 2.70, 12.75, 3.35),
    "tier3": (8.00, 3.38, 12.75, 4.00),
    "tier4": (7.80, 4.25, 12.75, 6.40),
}
TIER_LOGO_H = {"tier1": 0.42, "tier2": 0.40, "tier3": 0.42, "tier4": 0.30}
MAX_LOGO_W = 1.5
GAP = 0.15


def c(tag):
    return f"{{{CNS}}}{tag}"


# ---------------------------------------------------------------- charts

def _series_token(ser):
    """Return the {{TOKEN}} name in a series' name cell, or None (static name)."""
    v = ser.find(f"{c('tx')}/{c('strRef')}/{c('strCache')}/{c('pt')}/{c('v')}")
    if v is None or not v.text:
        return None
    m = TOKEN_RE.search(v.text)
    return m.group(1) if m else None


def _series_col(ser):
    """Column letter of the series in the embedded workbook (from its Sheet1!$B$1 ref)."""
    f = ser.find(f"{c('tx')}/{c('strRef')}/{c('f')}")
    return re.search(r"\$([A-Z]+)\$", f.text).group(1)


def _rewrite_cache(ref_el, values, n_label_row=False):
    """Replace the c:pt list inside a numRef/strRef's cache and fix its cell range."""
    cache = ref_el.find(c("numCache"))
    if cache is None:
        cache = ref_el.find(c("strCache"))
    for pt in cache.findall(c("pt")):
        cache.remove(pt)
    cache.find(c("ptCount")).set("val", str(len(values)))
    for i, v in enumerate(values):
        pt = etree.SubElement(cache, c("pt"))
        pt.set("idx", str(i))
        etree.SubElement(pt, c("v")).text = str(v)
    f = ref_el.find(c("f"))
    m = re.match(r"(.*!\$[A-Z]+\$)(\d+)(?::\$([A-Z]+)\$\d+)?$", f.text)
    start = int(m.group(2))
    if m.group(3):  # ranged ref: extend to N rows
        f.text = f"{m.group(1)}{start}:${m.group(3)}${start + len(values) - 1}"


def fill_charts(prs, spec, misses):
    """Rewrite both slide-6 charts' cached data. Returns column maps for the workbooks."""
    ms = spec["charts"]["market_size"]
    share = spec["charts"]["market_share"]
    years = [int(y) for y in ms["years"]]
    def _bad(v):
        return not isinstance(v, (int, float)) or isinstance(v, bool) or v != v or v < 0
    for tok, vals in ms["series"].items():
        if len(vals) != len(years):
            sys.exit(f"chart error: series {tok} has {len(vals)} values for {len(years)} years")
        if any(_bad(v) for v in vals):
            sys.exit(f"chart error: series {tok} has a non-numeric or negative value: {vals}")
    if any(_bad(v) for v in share.values()):
        sys.exit(f"chart error: market_share has a non-numeric or negative value: {share}")
    total = sum(share.values())
    if abs(total - 100) > 0.5:
        sys.exit(f"chart error: market_share sums to {total}, expected 100")

    charts = [sh.chart for sl in prs.slides for sh in sl.shapes if sh.has_chart]
    for chart in charts:
        cs = chart._chartSpace
        is_line = cs.find(f".//{c('lineChart')}") is not None
        colmap = {}  # column letter -> (display name unresolved token, values)
        for ser in cs.findall(f".//{c('ser')}"):
            tok = _series_token(ser)
            col = _series_col(ser)
            if is_line:
                if tok not in ms["series"]:
                    misses.append(("chart market_size", f"series token {tok} not in spec"))
                    continue
                vals = ms["series"][tok]
                _rewrite_cache(ser.find(f"{c('cat')}/{c('numRef')}"), years)
                _rewrite_cache(ser.find(f"{c('val')}/{c('numRef')}"), vals)
                colmap[col] = (tok, vals)
            else:
                key = tok if tok else "OTHER"
                if key not in share:
                    misses.append(("chart market_share", f"series token {key} not in spec"))
                    continue
                _rewrite_cache(ser.find(f"{c('val')}/{c('numRef')}"), [share[key]])
                colmap[col] = (key, [share[key]])
        _rewrite_workbook(chart.part, colmap, years if is_line else None, spec["tokens"])


def _rewrite_workbook(chart_part, colmap, years, tokens):
    """Make 'Edit Data' show the real numbers instead of the source deck's."""
    wb = openpyxl.load_workbook(io.BytesIO(chart_part.chart_workbook.xlsx_part.blob))
    ws = wb["Sheet1"]
    for t in list(ws.tables):  # stale table ranges confuse Excel after a rewrite
        del ws.tables[t]
    for row in ws.iter_rows(min_row=1, max_row=max(ws.max_row, 30), max_col=12):
        for cell in row:
            cell.value = None
    if years:  # market-size chart: years down column A
        ws["A1"] = "Year"
        for i, y in enumerate(years):
            ws.cell(row=2 + i, column=1, value=y)
    for col, (tok, vals) in colmap.items():
        ws[f"{col}1"] = tokens.get(tok, "Other Players" if tok == "OTHER" else tok)
        for i, v in enumerate(vals):
            ws[f"{col}{2 + i}"] = v
    buf = io.BytesIO()
    wb.save(buf)
    chart_part.chart_workbook.update_from_xlsx_blob(buf.getvalue())


# ---------------------------------------------------------------- logos

def _center_in(shape, band):
    cx = Emu(int(shape.left + shape.width / 2)).inches
    cy = Emu(int(shape.top + shape.height / 2)).inches
    return band[0] <= cx <= band[2] and band[1] <= cy <= band[3]


def _flow_layout(sizes, band):
    """Pack (w, h) items into centered rows inside band; shrink until they fit."""
    x0, y0, x1, y1 = band
    bw, bh = x1 - x0, y1 - y0
    scale = 1.0
    for _ in range(8):
        scaled = [(w * scale, h * scale) for w, h in sizes]
        rows, cur, curw = [], [], 0.0
        for i, (w, h) in enumerate(scaled):
            add = w if not cur else w + GAP
            if cur and curw + add > bw:
                rows.append(cur)
                cur, curw, add = [], 0.0, w
            cur.append((i, w, h))
            curw += add
        rows.append(cur)
        row_hs = [max(h for _, _, h in r) for r in rows]
        tot_h = sum(row_hs) + GAP * (len(rows) - 1)
        if tot_h <= bh:
            break
        scale *= 0.88
    pos = {}
    y = y0 + (bh - tot_h) / 2
    for r, rh in zip(rows, row_hs):
        row_w = sum(w for _, w, _ in r) + GAP * (len(r) - 1)
        x = x0 + (bw - row_w) / 2
        for i, w, h in r:
            pos[i] = (x, y + (rh - h) / 2, w, h)
            x += w + GAP
        y += rh + GAP
    return pos


def fill_logos(prs, spec, spec_dir):
    logos = spec["logos"]
    manifest_path = (spec_dir / logos["manifest"]).resolve()
    manifest = json.loads(manifest_path.read_text())
    by_name = {e["name"]: e for e in manifest["companies"]}
    logo_dir = manifest_path.parent
    slide = prs.slides[SLIDE8 - 1]

    for tier, band in BANDS.items():
        names = logos.get(tier) or []
        if not names:
            if tier == "tier3":
                continue  # keep the template's generic end-user icons
            sys.exit(f"logo error: {tier} has no companies — every tier band needs at least one")

        # clear the band
        removed_rids = []
        for sh in list(slide.shapes):
            if sh.shape_type == MSO_SHAPE_TYPE.PICTURE and _center_in(sh, band):
                blip = sh._element.find(f".//{{http://schemas.openxmlformats.org/drawingml/2006/main}}blip")
                if blip is not None:
                    removed_rids.append(blip.get(f"{{{RNS}}}embed"))
                sh._element.getparent().remove(sh._element)
        still_used = set(re.findall(r'r:(?:embed|link)="([^"]+)"',
                                    etree.tostring(slide.part._element).decode()))
        for rid in removed_rids:
            if rid and rid not in still_used:
                slide.part.drop_rel(rid)

        # measure items
        h0 = TIER_LOGO_H[tier]
        items = []
        for name in names:
            e = by_name.get(name)
            if e and e.get("file"):
                aspect = e["width"] / e["height"]
                # equal-AREA sizing: square icons and wide wordmarks read as the
                # same visual weight (pure height-normalizing made icons look tiny)
                area = h0 * h0 * 1.6
                h = min(max((area / aspect) ** 0.5, 0.55 * h0), 1.3 * h0)
                w = aspect * h
                if w > MAX_LOGO_W:
                    w = MAX_LOGO_W
                    h = w / aspect
                items.append(("img", logo_dir / e["file"], w, h))
            else:
                w = min(max(0.115 * len(name) + 0.25, 0.7), 1.6)
                items.append(("tile", name, w, h0 * 0.78))

        pos = _flow_layout([(w, h) for _, _, w, h in items], band)
        for i, (kind, payload, _, _) in enumerate(items):
            x, y, w, h = pos[i]
            if kind == "img":
                slide.shapes.add_picture(str(payload), Inches(x), Inches(y),
                                         Inches(w), Inches(h))
            else:
                _add_name_tile(slide, payload, x, y, w, h)


def _add_name_tile(slide, name, x, y, w, h):
    """Fallback when no logo could be fetched: a clean bordered name tile."""
    box = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE,
                                 Inches(x), Inches(y), Inches(w), Inches(h))
    box.adjustments[0] = 0.16
    box.fill.solid()
    box.fill.fore_color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    box.line.color.rgb = RGBColor(0xB0, 0xB0, 0xB0)
    box.line.width = Pt(0.75)
    box.shadow.inherit = False
    tf = box.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = Inches(0.03)
    tf.margin_top = tf.margin_bottom = Inches(0.01)
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    run = p.add_run()
    run.text = name
    run.font.size = Pt(8)
    run.font.bold = True
    run.font.color.rgb = RGBColor(0x40, 0x40, 0x40)


# ---------------------------------------------------------------- slide 12 timeline

SLIDE12 = 12
N_CHEVRONS = 7  # ponytail: the template's SmartArt timeline always has 7 year chevrons

_MONTHS = {m: i for i, m in enumerate(
    "jan feb mar apr may jun jul aug sep oct nov dec".split(), start=1)}


def _assign_slots_by_date(tokens, cards):
    """Permute the 10 acquisitions so date order follows card x-position.

    Cards are at fixed template positions; putting the earliest deal in the
    leftmost card keeps every connector short and near-vertical instead of
    sweeping across the slide. The spec's acquisition list is treated as
    unordered — slot placement is this function's job, not the researcher's.
    """
    def date_key(i):
        v = str(tokens.get(f"DATE_{i}", ""))
        y = re.search(r"\d{4}", v)
        m = re.search(r"[A-Za-z]{3}", v)
        return (int(y.group(0)) if y else 9999,
                _MONTHS.get(m.group(0).lower(), 0) if m else 0)

    slots_by_x = sorted(cards, key=lambda s: int(cards[s].left + cards[s].width / 2))
    deals_by_date = sorted(cards, key=date_key)
    fields = ("ACQUISITION_{}_ACQUIRER", "ACQUISITION_{}_TARGET", "DATE_{}")
    old = {f.format(i): tokens.get(f.format(i), "") for i in cards for f in fields}
    for slot, deal in zip(slots_by_x, deals_by_date):
        for f in fields:
            tokens[f.format(slot)] = old[f.format(deal)]


def fix_timeline(prs, spec, misses):
    """Re-aim each acquisition card's connector at the chevron matching its date.

    The template's card/connector positions encode the source deck's M&A history;
    with new data the connectors would point at wrong years (and slot 10 has no
    connector at all in the source deck). Cards stay put — only the timeline end
    of each connector slides to its year's chevron, giving slanted callout lines.
    """
    tokens = spec["tokens"]
    try:
        years = [int(tokens[f"YEAR_{k}"]) for k in range(1, N_CHEVRONS + 1)]
    except (KeyError, ValueError):
        misses.append(("slide 12", "YEAR_1..YEAR_7 must all be integer years"))
        return
    slide = prs.slides[SLIDE12 - 1]

    # the SmartArt timeline is the WIDE graphicFrame — slide 12 also carries a
    # 0x0 OLE-object graphicFrame that must not win this lookup
    frame = max((sh for sh in slide.shapes if sh._element.tag.endswith("}graphicFrame")),
                key=lambda sh: int(sh.width))
    f_left, f_top = Emu(frame.left).inches, Emu(frame.top).inches
    f_w, f_h = Emu(frame.width).inches, Emu(frame.height).inches
    t_mid = f_top + f_h / 2

    cards = {int(sh.name.split()[-1]): sh for sh in slide.shapes
             if sh.name.startswith("Acquisition ")}
    conns = [sh for sh in slide.shapes if sh.shape_type == MSO_SHAPE_TYPE.LINE]

    _assign_slots_by_date(tokens, cards)

    # pair connectors to cards by geometry: the card-side endpoint should hug the card
    def cost(conn, card):
        cx = Emu(conn.left).inches
        c_top, c_bot = Emu(conn.top).inches, Emu(int(conn.top + conn.height)).inches
        card_top, card_bot = Emu(card.top).inches, Emu(int(card.top + card.height)).inches
        card_l, card_r = Emu(card.left).inches, Emu(int(card.left + card.width)).inches
        if c_bot <= t_mid + 0.2:  # card above the timeline
            if card_bot > t_mid:
                return None
            dy = abs(card_bot - c_top)
        else:
            if card_top < t_mid:
                return None
            dy = abs(c_bot - card_top)
        dx = 0 if card_l <= cx <= card_r else min(abs(cx - card_l), abs(cx - card_r))
        return dy + dx

    pairs = sorted((c, ci, slot) for ci, conn in enumerate(conns)
                   for slot, card in cards.items()
                   if (c := cost(conn, card)) is not None)
    conn_of, taken_conn, taken_slot = {}, set(), set()
    for c, ci, slot in pairs:
        if ci in taken_conn or slot in taken_slot:
            continue
        conn_of[slot] = conns[ci]
        taken_conn.add(ci)
        taken_slot.add(slot)

    # original card-side geometry per connector: all template connectors are vertical,
    # so both endpoints share x = conn.left; the endpoint nearer the timeline moves
    geo = {}  # slot -> (card_x, card_y, timeline_y) in EMU
    for slot, conn in conn_of.items():
        top, bot = int(conn.top), int(conn.top + conn.height)
        if abs(Emu(top).inches - t_mid) <= abs(Emu(bot).inches - t_mid):
            geo[slot] = (int(conn.left), bot, top)
        else:
            geo[slot] = (int(conn.left), top, bot)

    # slots with no connector in the template (slot 10 in the source deck): clone one
    from copy import deepcopy
    for slot in sorted(set(cards) - taken_slot):
        card = cards[slot]
        donor = next(iter(conn_of.values()))
        el = deepcopy(donor._element)
        max_id = max(int(e.get("id")) for e in slide.shapes._spTree.iter()
                     if e.tag.endswith("}cNvPr"))
        el.find(".//" + el.tag.split("}")[0] + "}nvCxnSpPr")[0].set("id", str(max_id + 1))
        slide.shapes._spTree.append(el)
        conn_of[slot] = slide.shapes[-1]
        card_cx = int(card.left + card.width / 2)
        if Emu(int(card.top)).inches > t_mid:  # card below: line runs frame-bottom -> card-top
            geo[slot] = (card_cx, int(card.top), int(Inches(f_top + f_h)))
        else:  # card above: line runs card-bottom -> frame-top
            geo[slot] = (card_cx, int(card.top + card.height), int(Inches(f_top)))

    # re-aim: keep the card-side endpoint, slide the timeline-side one to the
    # chevron matching the deal's year. Write xfrm directly — off/ext give the
    # bounding box, flipH says whether the line runs TL->BR or TR->BL.
    from pptx.oxml.ns import qn as _qn
    for slot, conn in conn_of.items():
        date_val = str(tokens.get(f"DATE_{slot}", ""))
        m = re.search(r"(\d{4})", date_val)
        if not m or int(m.group(1)) not in years:
            misses.append(("slide 12", f"DATE_{slot} ({date_val!r}) must contain a year "
                                       f"shown on the timeline {years[0]}-{years[-1]}"))
            continue
        k = years.index(int(m.group(1))) + 1
        card_x, card_y, tl_y = geo[slot]
        tl_x = int(Inches(f_left + f_w * (k - 0.5) / N_CHEVRONS))
        xfrm = conn._element.find(_qn("p:spPr") + "/" + _qn("a:xfrm"))
        # template convention: the oval tail (the "dot") renders at the bbox
        # bottom when flipV="1", at the top otherwise — keep the dot on the
        # timeline end; flipH mirrors the same way horizontally
        for flag, on in (("flipV", tl_y > card_y), ("flipH", tl_x > card_x)):
            if on:
                xfrm.set(flag, "1")
            elif flag in xfrm.attrib:
                del xfrm.attrib[flag]
        off, ext = xfrm.find(_qn("a:off")), xfrm.find(_qn("a:ext"))
        off.set("x", str(min(card_x, tl_x)))
        off.set("y", str(min(card_y, tl_y)))
        ext.set("cx", str(abs(card_x - tl_x)))
        ext.set("cy", str(abs(card_y - tl_y)))


# ---------------------------------------------------------------- tokens

def _slide_scope_map(prs):
    """Map part -> slide number, so slide-scoped tokens reach notes/charts/SmartArt."""
    scope = {}
    for idx, slide in enumerate(prs.slides, start=1):
        scope[slide.part.partname] = idx
        if slide.has_notes_slide:
            scope[slide.notes_slide.part.partname] = idx
        for rel in slide.part.rels.values():
            if rel.is_external:
                continue
            pn = str(rel.target_part.partname)
            if "/charts/chart" in pn or "/diagrams/" in pn:
                scope[rel.target_part.partname] = idx
    return scope


def _xml_escape(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def fill_tokens(prs, spec):
    """Replace {{TOKEN}} everywhere. Returns (missing, used) token-name sets."""
    tokens = spec.get("tokens", {})
    per_slide = spec.get("per_slide", {})
    scope = _slide_scope_map(prs)
    missing, used = [], set()

    def make_replacer(effective, partname, escape):
        def repl(m):
            key = m.group(1)
            used.add(key)
            # blank counts as unfilled for required tokens — a present-but-empty
            # key must not slip a blank cell past validation
            if str(effective.get(key, "")).strip():
                # single-line by contract: \v/\n are illegal in XML text and
                # PowerPoint line breaks are <a:br/> elements we don't emit
                val = re.sub(r"\s*\n\s*", " ", str(effective[key]))
                return _xml_escape(val) if escape else val
            if key in OPTIONAL_TOKENS:
                return ""
            missing.append((str(partname), key))
            return m.group(0)
        return repl

    for part in prs.part.package.iter_parts():
        pn = str(part.partname)
        if not pn.endswith(".xml") or not pn.startswith("/ppt/"):
            continue
        n = scope.get(part.partname)
        effective = {**tokens, **per_slide.get(str(n), {})} if n else dict(tokens)
        if hasattr(part, "_element"):  # parsed XML parts: slides, notes, charts
            for el in part._element.iter():
                # only true text leaves (a:t, c:v) — python-pptx wrapper classes
                # expose read-only derived .text on containers like a:p
                if not (isinstance(el.tag, str) and el.tag.endswith(("}t", "}v"))):
                    continue
                if el.text and "{{" in el.text:
                    el.text = TOKEN_RE.sub(make_replacer(effective, pn, escape=False), el.text)
        elif hasattr(part, "_blob"):  # binary-loaded XML: SmartArt diagram parts
            xml = part._blob.decode("utf-8")
            if "{{" in xml:
                part._blob = TOKEN_RE.sub(make_replacer(effective, pn, escape=True), xml).encode("utf-8")
    return missing, used


# ---------------------------------------------------------------- validation

def scan_leftover_tokens(pptx_path):
    leftovers = []
    with zipfile.ZipFile(pptx_path) as z:
        for name in z.namelist():
            if not name.endswith(".xml"):
                continue
            xml = z.read(name).decode("utf-8", "ignore")
            for m in TOKEN_RE.finditer(xml):
                leftovers.append((name, m.group(1)))
            # a bare '{{' with no matching '}}' in any text node = a token that
            # PowerPoint split across runs (re-saving the template can do this)
            for m in re.finditer(r">([^<]*\{\{(?![^<]*\}\})[^<]*)<", xml):
                leftovers.append((name, f"SPLIT RUN: {m.group(1)[:40]!r}"))
    return leftovers


# ---------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("spec", type=Path)
    ap.add_argument("-o", "--out", type=Path, required=True)
    ap.add_argument("--template", type=Path, default=DEFAULT_TEMPLATE)
    args = ap.parse_args()

    spec = json.loads(args.spec.read_text())
    prs = Presentation(args.template)
    misses = []

    fill_charts(prs, spec, misses)
    fill_logos(prs, spec, args.spec.resolve().parent)
    fix_timeline(prs, spec, misses)
    missing, used = fill_tokens(prs, spec)
    misses += missing

    unused = set(spec.get("tokens", {})) - used - {"OTHER"}
    if unused:
        print(f"warning: spec tokens never found in template (typo?): {sorted(unused)}")
    if misses:
        for where, what in sorted(set(misses)):
            print(f"MISSING: {what}  (in {where})", file=sys.stderr)
        sys.exit(f"aborted: {len(set(misses))} unfilled required values — nothing was written")

    args.out.parent.mkdir(parents=True, exist_ok=True)
    prs.save(args.out)

    leftovers = scan_leftover_tokens(args.out)
    if leftovers:
        for name, tok in leftovers:
            print(f"LEFTOVER: {{{{{tok}}}}} in {name}", file=sys.stderr)
        sys.exit("validation failed: tokens survived the fill")
    print(f"OK: wrote {args.out} — all tokens filled, charts + workbooks + logos updated")


if __name__ == "__main__":
    main()
