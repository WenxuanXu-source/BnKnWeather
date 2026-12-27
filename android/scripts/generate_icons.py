# -*- coding: utf-8 -*-
"""Generate the official Weather app icon: "金日紫軌" (D1 evolution, flat edition).

Approved geometry: D1 日軌初升 revised with owner feedback (2026-12-27), colors set
to exact www.wenxuanxu.uk CSS custom properties (html[data-theme=dark]):
  background --bg        #0a0a0c
  purple     --accent    #9a6bff
  gold       --emphasis  #e9c46a
Pure flat solid colors only: no gradients, no shadows. Seamless semicircular caps.

Outputs legacy launcher PNGs, round launcher PNGs, adaptive foreground PNGs,
and the Play Store 512px artwork. Adaptive XMLs reference @color/ic_launcher_background
(#0a0a0c) + @mipmap/ic_launcher_foreground.
"""
from pathlib import Path
import math
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / "app" / "src" / "main" / "res"
DIST = ROOT / "dist"

BG = "#0a0a0c"
PURPLE = "#9a6bff"
GOLD = "#e9c46a"


def dot(d, cx, cy, r, color):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color)


def pill(d, x0, y0, x1, y1, color):
    r = (y1 - y0) / 2.0
    d.rectangle([x0 + r, y0, x1 - r, y1], fill=color)
    dot(d, x0 + r, (y0 + y1) / 2.0, r, color)
    dot(d, x1 - r, (y0 + y1) / 2.0, r, color)


def round_arc(d, cx, cy, r, start_deg, end_deg, width, color):
    """Exact annular sector plus centerline caps -> seamless semicircular ends."""
    hw = width / 2.0
    r_out, r_in = r + hw, r - hw
    steps = 240
    pts = []
    for i in range(steps + 1):
        rad = math.radians(start_deg + (end_deg - start_deg) * i / steps)
        pts.append((cx + math.cos(rad) * r_out, cy + math.sin(rad) * r_out))
    for i in range(steps, -1, -1):
        rad = math.radians(start_deg + (end_deg - start_deg) * i / steps)
        pts.append((cx + math.cos(rad) * r_in, cy + math.sin(rad) * r_in))
    d.polygon(pts, fill=color)
    for deg in (start_deg, end_deg):
        rad = math.radians(deg)
        dot(d, cx + math.cos(rad) * r, cy + math.sin(rad) * r, hw, color)


def render(size, mode="legacy"):
    """Render at 4x supersampling in a 256-unit design space.

    mode: 'legacy' (rounded square + purple inner frame), 'round' (circle bg),
          'foreground' (transparent adaptive foreground inside 66/108 safe circle).
    """
    S = size * 4
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if mode == "legacy":
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=58 * S / 256, fill=BG)
        d.rounded_rectangle(
            [11 * S / 256, 11 * S / 256, 245 * S / 256 - 1, 245 * S / 256 - 1],
            radius=46 * S / 256, outline=PURPLE, width=max(1, round(3.4 * S / 256)),
        )
        scale = 1.0
    elif mode == "round":
        d.ellipse([0, 0, S - 1, S - 1], fill=BG)
        scale = 0.96
    else:
        scale = 0.66

    ox = oy = 128 * (S / 256.0)
    k = scale * (S / 256.0)

    def mx(u):
        return ox + (u - 128.0) * k

    def my(v):
        return oy + (v - 128.0) * k

    cx2, cy2 = mx(128), my(164)
    round_arc(d, cx2, cy2, 94 * k, -158, -22, 13 * k, PURPLE)
    pill(d, mx(26), my(164), mx(230), my(176), PURPLE)
    pill(d, mx(78), my(187), mx(178), my(194), PURPLE)
    d.pieslice([cx2 - 68 * k, cy2 - 68 * k, cx2 + 68 * k, cy2 + 68 * k], 180, 360, fill=GOLD)
    pill(d, cx2 - 68 * k, cy2 - 1.5 * k, cx2 + 68 * k, cy2 + 0.5 * k, GOLD)

    return img.resize((size, size), Image.LANCZOS)


def main():
    densities = {"mdpi": 1.0, "hdpi": 1.5, "xhdpi": 2.0, "xxhdpi": 3.0, "xxxhdpi": 4.0}
    for name, mult in densities.items():
        out = RES / f"mipmap-{name}"
        out.mkdir(parents=True, exist_ok=True)
        render(round(48 * mult), "legacy").save(out / "ic_launcher.png")
        render(round(48 * mult), "round").save(out / "ic_launcher_round.png")
        render(round(108 * mult), "foreground").save(out / "ic_launcher_foreground.png")

    (RES / "mipmap-xxxhdpi" / "ic_launcher_playstore.png").unlink(missing_ok=True)
    DIST.mkdir(parents=True, exist_ok=True)
    render(512, "legacy").save(DIST / "icon-playstore-512.png")
    render(1024, "legacy").save(DIST / "icon-1024.png")
    print(f"Icons written under {RES} and {DIST}")


if __name__ == "__main__":
    main()
