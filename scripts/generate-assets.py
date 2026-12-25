#!/usr/bin/env python3
"""
Generate Google Search & multi-platform compliant Favicon suite + OGP image:
- favicon.ico (multi-size 16x16, 32x32, 48x48)
- favicon-48x48.png, favicon-96x96.png, favicon-144x144.png, favicon-192x192.png, favicon-512x512.png
- apple-touch-icon.png (180x180)
- favicon.svg
- og-image.png (1200x630)
"""

import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent


def render_master_icon(size: int = 1024) -> Image.Image:
    """
    Render a bold, high-contrast Battle Ball + Terastal Diamond Core icon
    at 1024x1024 supersampled resolution so circular Google Search crops (28x28)
    and iOS/Android home icons (180x180 / 192x192) stay razor-sharp.
    """
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Full-bleed rounded background (safe for both square, iOS squircle, and Google Search circle crop)
    bg_pad = int(size * 0.02)
    bg_radius = int(size * 0.23)
    draw.rounded_rectangle(
        [bg_pad, bg_pad, size - bg_pad, size - bg_pad],
        radius=bg_radius,
        fill=(15, 23, 42, 255),  # #0f172a deep slate
    )

    cx, cy = size // 2, size // 2
    r_outer = int(size * 0.41)
    bbox_ball = [cx - r_outer, cy - r_outer, cx + r_outer, cy + r_outer]

    # Bottom white hemisphere
    draw.pieslice(bbox_ball, start=0, end=180, fill=(244, 247, 252, 255))
    # Top crimson hemisphere
    draw.pieslice(bbox_ball, start=180, end=360, fill=(224, 42, 38, 255))

    # Subtle top highlight crescent for depth
    hl_r = int(r_outer * 0.84)
    draw.arc(
        [cx - hl_r, cy - hl_r, cx + hl_r, cy + hl_r],
        start=205,
        end=335,
        fill=(255, 138, 128, 150),
        width=max(2, int(size * 0.032)),
    )

    # Bold center divider band
    band_h = int(size * 0.048)
    draw.rectangle(
        [cx - r_outer, cy - band_h, cx + r_outer, cy + band_h],
        fill=(15, 23, 42, 255),
    )

    # Outer crisp dark ring around the sphere
    ring_w = max(4, int(size * 0.045))
    draw.ellipse(bbox_ball, outline=(15, 23, 42, 255), width=ring_w)

    # Center dark hub circle
    r_hub = int(size * 0.175)
    draw.ellipse(
        [cx - r_hub, cy - r_hub, cx + r_hub, cy + r_hub],
        fill=(15, 23, 42, 255),
    )

    # Center Terastal Cyan Diamond Gem (4-faceted jewel)
    d_r = int(size * 0.132)
    top = (cx, cy - d_r)
    right = (cx + d_r, cy)
    bottom = (cx, cy + d_r)
    left = (cx - d_r, cy)
    center = (cx, cy)

    # 4 facets for sparkling Terastal crystal look
    draw.polygon([top, right, center], fill=(56, 189, 248, 255))    # bright sky
    draw.polygon([top, center, left], fill=(125, 211, 252, 255))    # ice highlight
    draw.polygon([left, center, bottom], fill=(14, 165, 233, 255))  # mid cyan
    draw.polygon([center, right, bottom], fill=(2, 132, 199, 255))  # deep ocean cyan

    # Crisp white inner core diamond
    in_r = int(size * 0.048)
    draw.polygon(
        [(cx, cy - in_r), (cx + in_r, cy), (cx, cy + in_r), (cx - in_r, cy)],
        fill=(240, 249, 255, 255),
    )

    return img


def generate_og_image(master_icon: Image.Image, out_path: Path):
    w, h = 1200, 630
    og = Image.new("RGB", (w, h), (15, 23, 42))
    draw = ImageDraw.Draw(og)

    # Clean tactical accent bars (top crimson, bottom cyan)
    draw.rectangle([0, 0, w, 12], fill=(224, 42, 38))
    draw.rectangle([0, h - 12, w, h], fill=(14, 165, 233))

    # Elevated card frame
    draw.rounded_rectangle([48, 48, w - 48, h - 48], radius=28, fill=(23, 33, 48), outline=(51, 68, 94), width=2)

    # Paste master icon on left
    icon_sz = 248
    icon_resized = master_icon.resize((icon_sz, icon_sz), Image.Resampling.LANCZOS)
    og.paste(icon_resized, (88, (h - icon_sz) // 2), icon_resized)

    # Load font (prefer Noto Sans CJK JP if available, else DejaVu)
    font_candidates = [
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
        "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ]
    font_path = next((p for p in font_candidates if Path(p).exists()), None)

    if font_path and "CJK" in font_path:
        f_title = ImageFont.truetype(font_path, 62)
        f_sub = ImageFont.truetype(font_path, 26)
        f_pill = ImageFont.truetype(font_path, 21)
        draw.text((374, 162), "ポケ戦ナビ SV", fill=(248, 250, 252), font=f_title)
        draw.text((374, 256), "写真で相手編成記録 × 使用率順 × 1タップ高速ダメ計", fill=(186, 230, 253), font=f_sub)

        pills = ["選出画面AI読取", "技・テラス使用率", "第9世代ダメ計", "スマホ・PC対応"]
        px = 374
        for pl in pills:
            bbox = draw.textbbox((0, 0), pl, font=f_pill)
            pw = (bbox[2] - bbox[0]) + 28
            draw.rounded_rectangle([px, 344, px + pw, 394], radius=10, fill=(35, 49, 70), outline=(71, 95, 128), width=2)
            draw.text((px + 14, 355), pl, fill=(241, 245, 249), font=f_pill)
            px += pw + 12
    else:
        f_title = ImageFont.truetype(font_path, 62) if font_path else ImageFont.load_default()
        f_sub = ImageFont.truetype(font_path, 30) if font_path else ImageFont.load_default()
        draw.text((435, 185), "POKE BATTLE NAVI SV", fill=(248, 250, 252), font=f_title)
        draw.text((435, 275), "Photo Team Scan  |  Usage Stats  |  1-Tap Damage Calc", fill=(186, 230, 253), font=f_sub)
        # Visual HP bar illustration on card
        draw.rounded_rectangle([435, 355, 1060, 385], radius=15, fill=(38, 52, 74))
        draw.rounded_rectangle([435, 355, 810, 385], radius=15, fill=(34, 197, 94))
        draw.rectangle([810, 355, 885, 385], fill=(239, 68, 68))

    og.save(out_path, format="PNG", optimize=True)


def write_svg_icon(out_path: Path):
    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <rect x="5" y="5" width="246" height="246" rx="58" fill="#0f172a"/>
  <path d="M23 128 A105 105 0 0 0 233 128 Z" fill="#f4f7fc"/>
  <path d="M23 128 A105 105 0 0 1 233 128 Z" fill="#e02a26"/>
  <path d="M48 92 A88 88 0 0 1 208 92" fill="none" stroke="#ff8a80" stroke-width="8" stroke-linecap="round" opacity="0.6"/>
  <rect x="23" y="116" width="210" height="24" fill="#0f172a"/>
  <circle cx="128" cy="128" r="105" fill="none" stroke="#0f172a" stroke-width="11"/>
  <circle cx="128" cy="128" r="45" fill="#0f172a"/>
  <polygon points="128,94 162,128 128,128" fill="#38bdf8"/>
  <polygon points="128,94 128,128 94,128" fill="#7dd3fc"/>
  <polygon points="94,128 128,128 128,162" fill="#0ea5e9"/>
  <polygon points="128,128 162,128 128,162" fill="#0284c7"/>
  <polygon points="128,116 140,128 128,140 116,128" fill="#f0f9ff"/>
</svg>
"""
    out_path.write_text(svg, encoding="utf-8")


def main():
    master = render_master_icon(1024)

    sizes_png = {
        "favicon-48x48.png": 48,
        "favicon-96x96.png": 96,
        "favicon-144x144.png": 144,
        "favicon-192x192.png": 192,
        "favicon-512x512.png": 512,
        "apple-touch-icon.png": 180,
    }

    for fname, sz in sizes_png.items():
        resized = master.resize((sz, sz), Image.Resampling.LANCZOS)
        resized.save(ROOT / fname, format="PNG", optimize=True)

    # Multi-resolution ICO containing 16x16, 32x32, and 48x48 (exact Google Search & browser compliance)
    master.save(
        ROOT / "favicon.ico",
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48)],
    )

    write_svg_icon(ROOT / "favicon.svg")
    generate_og_image(master, ROOT / "og-image.png")
    print("Generated all favicon & OGP assets successfully!")


if __name__ == "__main__":
    main()
