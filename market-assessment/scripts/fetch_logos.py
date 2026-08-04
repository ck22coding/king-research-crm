#!/usr/bin/env python3
"""Fetch company logos for the market-assessment deck (slide 8).

Usage:
    python3 fetch_logos.py companies.json out_dir/

companies.json: [{"name": "Optum", "domain": "optum.com", "wikipedia": "Optum"}, ...]
  - "domain" drives the logo APIs; "wikipedia" (optional) overrides the page title.

Writes <out_dir>/<slug>.png (RGBA, border-trimmed) and <out_dir>/manifest.json.

Source chain (first hit wins):
  1. logo.dev             (only if LOGO_DEV_TOKEN env var is set — best quality)
  2. Wikipedia pageimage  (only if the page's image filename looks like a logo/seal)
  3. apistemic            (keyless, 256px — but serves generic letter-tiles for
                           companies it doesn't know, so Wikipedia goes first)
  4. DuckDuckGo icons     (128px)
  5. Google s2 favicons   (128px; their 404-with-globe fallback is rejected)
A company may pin one fetcher with "source": "duckduckgo" etc. — the escape hatch
when QA spots a wrong/generic logo; fix the data, never the deck.

A company with no hit is recorded with "source": "none" — fill_deck.py renders a
styled name tile for it, so the deck never has a hole and never needs manual work.
"""
import io
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

UA = {"User-Agent": "KingResearchDeck/1.0 (carter@get-optimal.ai)"}
TIMEOUT = 15
MIN_PX = 64  # reject anything smaller (favicon junk)


def slugify(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def http_get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
        return resp.read(), resp.status


def as_image(data):
    """Return a PIL image if data decodes and is big enough, else None."""
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
    except Exception:
        return None
    if max(im.size) < MIN_PX:
        return None
    return im


def try_logo_dev(domain):
    token = os.environ.get("LOGO_DEV_TOKEN")
    if not token or not domain:
        return None
    data, _ = http_get(f"https://img.logo.dev/{domain}?token={token}&size=256&format=png")
    return as_image(data)


def try_apistemic(domain):
    if not domain:
        return None
    data, _ = http_get(f"https://logos-api.apistemic.com/domain:{domain}")
    # ponytail: apistemic serves generated single-letter tiles for unknown companies;
    # those flat images compress under ~1KB while real logos are several KB.
    if len(data) < 2000:
        return None
    return as_image(data)


def try_wikipedia(title):
    q = urllib.parse.urlencode({
        "action": "query", "titles": title, "prop": "pageimages",
        "piprop": "thumbnail|name", "pithumbsize": 400,
        "redirects": 1, "format": "json",
    })
    data, _ = http_get(f"https://en.wikipedia.org/w/api.php?{q}")
    pages = json.loads(data).get("query", {}).get("pages", {})
    for page in pages.values():
        imgname = (page.get("pageimage") or "").lower()
        thumb = page.get("thumbnail", {}).get("source")
        # only accept images that are actually logos, not HQ photos etc.
        if thumb and re.search(r"logo|seal|emblem|wordmark", imgname):
            img_data, _ = http_get(thumb)
            return as_image(img_data)
    return None


def try_duckduckgo(domain):
    if not domain:
        return None
    data, _ = http_get(f"https://icons.duckduckgo.com/ip3/{domain}.ico")
    return as_image(data)


def try_google(domain):
    if not domain:
        return None
    url = f"https://www.google.com/s2/favicons?domain={domain}&sz=128"
    data, status = http_get(url)
    if status != 200:  # 404 = google's default globe icon
        return None
    return as_image(data)


CHAIN = [
    ("logo.dev", lambda c: try_logo_dev(c.get("domain"))),
    ("wikipedia", lambda c: try_wikipedia(c.get("wikipedia") or c["name"])),
    ("apistemic", lambda c: try_apistemic(c.get("domain"))),
    ("duckduckgo", lambda c: try_duckduckgo(c.get("domain"))),
    ("google", lambda c: try_google(c.get("domain"))),
]


def trim(im):
    """Trim transparent and near-white borders so logos sit tight in their boxes."""
    im = im.convert("RGBA")
    alpha_box = im.getchannel("A").getbbox()
    if alpha_box:
        im = im.crop(alpha_box)
    # trim near-white margins (common on favicon-style logos with white padding)
    gray = im.convert("L").point(lambda p: 0 if p > 245 else 255)
    box = gray.getbbox()
    if box:
        im = im.crop(box)
    return im


def fetch_one(company):
    chain = CHAIN
    if company.get("logo_url"):  # research-supplied exact image URL wins outright
        chain = [("custom", lambda c: as_image(http_get(c["logo_url"])[0]))]
    elif company.get("source"):  # pinned fetcher, e.g. "duckduckgo"
        chain = [(s, fn) for s, fn in CHAIN if s == company["source"]]
        if not chain:
            print(f"  WARN {company['name']}: unknown source {company['source']!r} — "
                  f"valid: {[s for s, _ in CHAIN]}")
    attempts = []
    for source, fn in chain:
        try:
            im = fn(company)
            attempts.append(f"{source}: no usable image" if im is None else source)
        except Exception as e:
            im = None
            attempts.append(f"{source}: {type(e).__name__}: {e}")
        if im is not None:
            return trim(im), source, attempts
    return None, "none", attempts


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    companies = json.loads(Path(sys.argv[1]).read_text())
    out_dir = Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)

    manifest = {"companies": [], "failures": []}
    seen_slugs = {}
    for c in companies:
        im, source, attempts = fetch_one(c)
        slug = slugify(c["name"])
        if slug in seen_slugs:  # "R1 RCM" vs "R1-RCM" must not clobber each other
            seen_slugs[slug] += 1
            slug = f"{slug}-{seen_slugs[slug]}"
        else:
            seen_slugs[slug] = 1
        entry = {"name": c["name"], "slug": slug, "source": source}
        if im is not None:
            f = out_dir / f"{slug}.png"
            im.save(f)
            entry.update(file=f.name, width=im.width, height=im.height)
            print(f"  ok   {c['name']:<30} {source:<10} {im.width}x{im.height}")
        else:
            manifest["failures"].append(c["name"])
            print(f"  MISS {c['name']:<30} (will render as a name tile)")
            for a in attempts:
                print(f"         tried {a}")
        manifest["companies"].append(entry)

    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2))
    n_ok = len(companies) - len(manifest["failures"])
    print(f"{n_ok}/{len(companies)} logos fetched -> {out_dir}/manifest.json")


if __name__ == "__main__":
    main()
