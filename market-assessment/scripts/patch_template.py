#!/usr/bin/env python3
"""One-time (idempotent, re-runnable) template improvements found during pipeline QA.

Usage: python3 patch_template.py

1. Slide 6: the hardcoded "Millions" axis-unit text box becomes
   {{VALUE_UNIT_LABEL}} so a market sized in billions isn't mislabeled.
2. Slide 12: date-label boxes ({{DATE_N}}) widened to 0.85" so "Mon YYYY"
   never wraps mid-year.
3. Slide 14: the "Rationale" column header box widened so it stops wrapping
   mid-word (pre-existing defect inherited from the source deck).
4. Slide 8: title gets shrink-on-overflow (like slide 6 already had) so a long
   market name can't collide with the diagram panel below it.

Archives the current template to templates/_archive/<name>_<YYYY-MM-DD>.pptx
before writing (first run per day only, so iterations don't clobber the checkpoint).
"""
import datetime
import re
import shutil
import zipfile
from pathlib import Path

TEMPLATES = Path(__file__).resolve().parent.parent / "templates"
TEMPLATE = TEMPLATES / "market-assessment-template.pptx"
DATE_BOX_EMU = int(0.85 * 914400)


def patch_slide6(xml):
    return xml.replace(">Millions<", ">{{VALUE_UNIT_LABEL: e.g. $ Billions}}<"), "Millions<" in xml


def patch_slide12(xml):
    """Widen any shape whose text contains a {{DATE_N}} token to DATE_BOX_EMU."""
    changed = False
    out = []
    # walk <p:sp>...</p:sp> blocks; regex is fine here — slide XML has no nested sp
    for part in re.split(r"(<p:sp>.*?</p:sp>)", xml, flags=re.S):
        if part.startswith("<p:sp>") and re.search(r"\{\{\s*DATE_\d+", part):
            def widen(m):
                return m.group(1) + str(DATE_BOX_EMU) + m.group(3)
            new, n = re.subn(r'(<a:ext cx=")(\d+)(")',
                             lambda m: m.group(1) + str(DATE_BOX_EMU) + m.group(3)
                             if int(m.group(2)) < DATE_BOX_EMU else m.group(0), part)
            if new != part:
                changed = True
            part = new
        out.append(part)
    return "".join(out), changed


def patch_slide14(xml):
    """Widen the 'Rationale' header box (0.44" -> 1.1", kept centered) to stop
    its pre-existing mid-word wrap."""
    changed = False
    out = []
    for part in re.split(r"(<p:sp>.*?</p:sp>)", xml, flags=re.S):
        if part.startswith("<p:sp>") and re.search(r">Rationale\s*<", part):
            m = re.search(r'<a:off x="(\d+)" y="(\d+)"/><a:ext cx="(\d+)" cy="(\d+)"/>', part)
            if m and int(m.group(3)) < 1006000:
                x, cx = int(m.group(1)), int(m.group(3))
                new_cx = int(1.1 * 914400)
                new_x = x - (new_cx - cx) // 2
                part = part.replace(m.group(0),
                                    f'<a:off x="{new_x}" y="{m.group(2)}"/><a:ext cx="{new_cx}" cy="{m.group(4)}"/>')
                changed = True
        out.append(part)
    return "".join(out), changed


def patch_slide8(xml):
    """Give the slide-8 title shrink-on-overflow, matching slide 6."""
    m = re.search(r'(<p:sp>(?:(?!</p:sp>).)*?ph type="title"(?:(?!</p:sp>).)*?</p:sp>)', xml, re.S)
    if not m or "normAutofit" in m.group(1):
        return xml, False
    sp = m.group(1)
    if "<a:noAutofit/>" in sp:
        new_sp = sp.replace("<a:noAutofit/>", '<a:normAutofit/>')
    else:
        new_sp = sp.replace("</a:bodyPr>", '<a:normAutofit/></a:bodyPr>', 1) \
            if "</a:bodyPr>" in sp else sp.replace("<a:bodyPr/>", '<a:bodyPr><a:normAutofit/></a:bodyPr>', 1)
    if new_sp == sp:  # self-closing bodyPr with attributes
        new_sp = re.sub(r"(<a:bodyPr[^/>]*)/>", r"\1><a:normAutofit/></a:bodyPr>", sp, count=1)
    return xml.replace(sp, new_sp), new_sp != sp


def main():
    with zipfile.ZipFile(TEMPLATE) as z:
        names = z.namelist()
        data = {n: z.read(n) for n in names}

    s6, ch6 = patch_slide6(data["ppt/slides/slide6.xml"].decode("utf-8"))
    s12, ch12 = patch_slide12(data["ppt/slides/slide12.xml"].decode("utf-8"))
    s14, ch14 = patch_slide14(data["ppt/slides/slide14.xml"].decode("utf-8"))
    s8, ch8 = patch_slide8(data["ppt/slides/slide8.xml"].decode("utf-8"))
    if not (ch6 or ch12 or ch14 or ch8):
        print("template already patched — nothing to do")
        return

    archive = TEMPLATES / "_archive"
    archive.mkdir(exist_ok=True)
    stamp = datetime.date.today().isoformat()
    checkpoint = archive / f"market-assessment-template_{stamp}.pptx"
    if not checkpoint.exists():  # keep the day's FIRST pre-patch state
        shutil.copy2(TEMPLATE, checkpoint)

    data["ppt/slides/slide6.xml"] = s6.encode("utf-8")
    data["ppt/slides/slide12.xml"] = s12.encode("utf-8")
    data["ppt/slides/slide14.xml"] = s14.encode("utf-8")
    data["ppt/slides/slide8.xml"] = s8.encode("utf-8")
    # write to a sibling temp file, then atomic-replace — an interrupted write
    # must never leave the canonical template truncated
    tmp = TEMPLATE.with_suffix(".pptx.tmp")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
        for n in names:
            z.writestr(n, data[n])
    tmp.replace(TEMPLATE)
    print(f"patched: slide6 unit={ch6}, slide12 dates={ch12}, slide14 rationale={ch14}, "
          f"slide8 autofit={ch8}; checkpoint: _archive/{checkpoint.name}")


if __name__ == "__main__":
    main()
