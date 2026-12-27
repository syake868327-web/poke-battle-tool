#!/usr/bin/env python3
"""
Build compact high-accuracy visual feature database for ALL SV Pokémon (~797 species/forms)
using the EXACT official Pokémon Scarlet & Violet in-game 2D Team Preview Menu Icons:
  https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-ix/scarlet-violet/icons/{id}.png

Feature layout per Pokémon (113 uint8 bytes, packed in base64):
  [0]        : tight bounding-box aspect ratio = clamp(round((w/h) * 40), 10, 120)
  [1..12]    : 12-bin L2-normalized HSV/neutral color histogram (0..100)
  [13..112]  : 5x5 spatial grid (25 cells x 4 bytes: avgR, avgG, avgB, silhouetteFill% in 0..100)
"""

import base64
import io
import json
import math
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"

SV_ICON_BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-ix/scarlet-violet/icons/"
HOME_SPRITE_BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/home/"
FALLBACK_SPRITE_BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/"


def rgb_to_hsv_deg(r: float, g: float, b: float):
    mx = max(r, g, b)
    mn = min(r, g, b)
    diff = mx - mn
    if diff < 1e-6:
        h = 0.0
    elif mx == r:
        h = (60.0 * ((g - b) / diff) + 360.0) % 360.0
    elif mx == g:
        h = (60.0 * ((b - r) / diff) + 120.0) % 360.0
    else:
        h = (60.0 * ((r - g) / diff) + 240.0) % 360.0
    s = 0.0 if mx < 1e-6 else (diff / mx)
    return h, s, mx


def color_bin_index(r: float, g: float, b: float) -> int:
    h, s, v = rgb_to_hsv_deg(r, g, b)
    if s < 0.16:
        if v < 0.30:
            return 0  # Black / Dark outline
        if v < 0.72:
            return 1  # Gray
        return 2      # White
    if s < 0.42 and v < 0.64 and (h < 52 or h >= 332):
        return 3      # Brown / Tan
    if h < 22 or h >= 340:
        return 4      # Red
    if h < 48:
        return 5      # Orange
    if h < 76:
        return 6      # Yellow
    if h < 160:
        return 7      # Green
    if h < 205:
        return 8      # Cyan / Ice
    if h < 255:
        return 9      # Blue
    if h < 300:
        return 10     # Purple / Indigo
    return 11         # Pink / Magenta


def compute_sv_icon_signature(img: Image.Image):
    rgba = img.convert("RGBA")
    if max(rgba.size) > 120:
        rgba.thumbnail((120, 120), Image.Resampling.LANCZOS)
    w, h = rgba.size
    px = rgba.load()

    xs, ys = [], []
    for y in range(h):
        for x in range(w):
            if px[x, y][3] > 64:
                xs.append(x)
                ys.append(y)

    if len(xs) < 16:
        return None

    x0, x1 = min(xs), max(xs)
    y0, y1 = min(ys), max(ys)
    bw = max(1, x1 - x0 + 1)
    bh = max(1, y1 - y0 + 1)

    aspect_q = max(10, min(120, int(round((bw / bh) * 40.0))))

    hist = [0.0] * 12
    cells = [[0.0, 0.0, 0.0, 0, 0] for _ in range(25)]

    for y in range(y0, y1 + 1):
        cy = min(4, int(((y - y0) / bh) * 5))
        for x in range(x0, x1 + 1):
            cx = min(4, int(((x - x0) / bw) * 5))
            cidx = cy * 5 + cx
            r, g, b, a = px[x, y]
            cells[cidx][4] += 1
            if a > 64:
                nr = r / 255.0
                ng = g / 255.0
                nb = b / 255.0
                hist[color_bin_index(nr, ng, nb)] += 1.0
                cells[cidx][0] += nr
                cells[cidx][1] += ng
                cells[cidx][2] += nb
                cells[cidx][3] += 1

    h_norm = math.sqrt(sum(v * v for v in hist)) or 1.0
    vec = [aspect_q] + [int(round((v / h_norm) * 100)) for v in hist]

    for sr, sg, sb, fgc, totc in cells:
        if fgc > 0:
            vec.extend([
                int(round((sr / fgc) * 100)),
                int(round((sg / fgc) * 100)),
                int(round((sb / fgc) * 100)),
                int(round((fgc / max(1, totc)) * 100)),
            ])
        else:
            vec.extend([0, 0, 0, 0])

    return bytes(max(0, min(255, v)) for v in vec)


def fetch_and_sig(poke_id: str, sprite_num: int):
    for base in (SV_ICON_BASE, HOME_SPRITE_BASE, FALLBACK_SPRITE_BASE):
        try:
            url = f"{base}{sprite_num}.png"
            req = urllib.request.Request(url, headers={"User-Agent": "PokeBattleToolSVSigBuilder/3.0"})
            with urllib.request.urlopen(req, timeout=15) as resp:
                img = Image.open(io.BytesIO(resp.read()))
            sig = compute_sv_icon_signature(img)
            if sig:
                return poke_id, sig, (base == SV_ICON_BASE)
        except Exception:
            continue
    return poke_id, None, False


def main():
    dex = json.loads((DATA_DIR / "dex.json").read_text(encoding="utf-8"))
    stats = json.loads((DATA_DIR / "stats-latest.json").read_text(encoding="utf-8"))

    # Include ALL 797 SV Pokémon from official Pokémon HOME stats!
    target_ids = []
    seen = set()
    for p in stats["pokemon"]:
        pid = p["id"]
        if pid in dex["pokemon"] and pid not in seen:
            target_ids.append(pid)
            seen.add(pid)

    print(f"Building SV In-Game 2D Menu Icon signatures for ALL {len(target_ids)} SV Pokémon...")
    sigs = {}
    sv_exact_count = 0
    with ThreadPoolExecutor(max_workers=36) as pool:
        futures = {
            pool.submit(fetch_and_sig, pid, dex["pokemon"][pid]["sprite"]): pid
            for pid in target_ids
        }
        for fut in as_completed(futures):
            pid = futures[fut]
            try:
                _, vec_bytes, is_sv = fut.result()
                if vec_bytes:
                    sigs[pid] = vec_bytes
                    if is_sv:
                        sv_exact_count += 1
            except Exception as exc:
                print(f"Skip {pid}: {exc}")

    ordered_ids = [pid for pid in target_ids if pid in sigs]
    packed = b"".join(sigs[pid] for pid in ordered_ids)
    payload = {
        "v": 3,
        "dim": 113,
        "ids": ordered_ids,
        "b64": base64.b64encode(packed).decode("ascii"),
    }
    out_file = DATA_DIR / "sprite-sigs.json"
    out_file.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(
        f"Saved {len(ordered_ids)} signatures (SV exact icons: {sv_exact_count}/{len(ordered_ids)}) "
        f"to {out_file} ({out_file.stat().st_size / 1024:.1f} KB)"
    )


if __name__ == "__main__":
    main()
