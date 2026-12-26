"""Per-page link preview cards (1200x630) in the same style as assets/og.png: the skull sigil on the left
(reused from og.png), page title on the right. Run with the API's venv (has Pillow):
  ~/costofexile-api/.venv/bin/python ~/poe2-cost/scripts/og-pages.py
"""
import os
from PIL import Image, ImageDraw, ImageFont

SITE = os.path.expanduser("~/poe2-cost")
FONTS = os.path.expanduser("~/costofexile-api/app/assets")
INK, RED, MUTED = (236, 233, 226), (226, 74, 82), (139, 136, 145)

PAGES = {
    "graveyard": ("HARDCORE", "The Graveyard", "Characters that died this league: the gear they died in, what it was worth, their last words."),
    "market": ("PATH OF EXILE 2", "Market prices", "Uniques and currency priced hourly from the live market, with 7-day trends."),
    "pricing": ("HOW IT WORKS", "Pricing", "Uniques from poe.ninja, rares from similar listings on the official trade site, searched with your own login."),
    "confidence": ("HOW MUCH TO TRUST A PRICE", "Price confidence", "What the 1-4 bars mean, how the likely range is worked out, and how to make a price more certain."),
    "privacy": ("NO PERSONAL DATA", "Privacy", "No accounts, no IPs, no tracking cookies. What is shared, and what never leaves your browser."),
}


def font(name, size, weight=None):
    f = ImageFont.truetype(os.path.join(FONTS, name), size)
    if weight:
        try:
            f.set_variation_by_axes([weight])   # variable fonts (Cinzel, Cormorant): weight axis
        except Exception:
            pass
    return f


def wrap(d, text, f, width):
    lines, cur = [], ""
    for w in text.split():
        t = (cur + " " + w).strip()
        if d.textlength(t, font=f) <= width:
            cur = t
        else:
            lines.append(cur); cur = w
    return lines + [cur]


base = Image.open(os.path.join(SITE, "assets", "og.png")).convert("RGB")
for slug, (kicker, title, body) in PAGES.items():
    im = base.copy()
    d = ImageDraw.Draw(im)
    # clear the home page text, keep frame + sigil: black, fading in from x=392 so the sigil's glow has no hard edge
    mask = Image.new("L", im.size, 0)
    md = ImageDraw.Draw(mask)
    for i in range(70):
        md.line((392 + i, 40, 392 + i, 588), fill=int(255 * i / 70))
    md.rectangle((462, 40, 1168, 588), fill=255)
    im.paste((0, 0, 0), (0, 0) + im.size, mask)
    x, w = 470, 660
    d.text((x, 74), "costofexile.com", font=font("IBMPlexMono-Medium.ttf", 21), fill=MUTED)
    d.text((x, 150), kicker, font=font("CormorantGaramond.ttf", 38, 500), fill=(200, 196, 204))
    size = 84
    while font("Cinzel.ttf", size, 700).getlength(title) > w and size > 40:
        size -= 2
    d.text((x, 196), title, font=font("Cinzel.ttf", size, 700), fill=RED)
    fb, y = font("CormorantGaramond.ttf", 33, 500), 196 + size + 44
    for line in wrap(d, body, fb, w)[:4]:
        d.text((x, y), line, font=fb, fill=INK); y += 44
    d.text((x, 562), "A gear-pricing tool for the PoE 2 community", font=font("IBMPlexMono-Medium.ttf", 19), fill=MUTED)
    out = os.path.join(SITE, "assets", f"og-{slug}.png")
    im.save(out, optimize=True)
    print(out)
