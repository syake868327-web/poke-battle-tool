#!/usr/bin/env python3
"""
Precompute compact 48-dim perceptual visual signatures (12-bin HSV/earth color histogram
+ 3x3 spatial RGB & silhouette density) for Pokémon sprites so the browser can match
Switch Team Preview photos locally in <30ms with ZERO API key.
"""

import io
import json
import math
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SPRITE_BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/"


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
    v = mx
    return h, s, v


def color_bin_index(r: float, g: float, b: float) -> int:
    h, s, v = rgb_to_hsv_deg(r, g, b)
    if s < 0.16:
        if v < 0.30:
            return 0  # Dark / Black
        if v < 0.68:
            return 1  # Gray / Silver
        return 2      # White / Light
    if s < 0.42 and v < 0.64 and (h < 52 or h >= 332):
        return 3      # Brown / Tan / Earth
    if h < 22 or h >= 340:
        return 4      # Red / Crimson
    if h < 48:
        return 5      # Orange / Gold
    if h < 76:
        return 6      # Yellow
    if h < 160:
        return 7      # Green
    if h < 205:
        return 8      # Cyan / Ice
    if h < 255:
        return 9      # Blue
    if h < 300:
        return 10     # Violet / Indigo
    return 11         # Pink / Magenta


def compute_signature_from_rgba(img: Image.Image):
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    xs, ys, fg_pixels = [], [], []
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 48:
                xs.append(x)
                ys.append(y)
                fg_pixels.append((x, y, r, g, b))

    if len(fg_pixels) < 12:
        return None

    xs_sorted = sorted(xs)
    ys_sorted = sorted(ys)
    x0 = xs_sorted[int(len(xs_sorted) * 0.02)]
    x1 = max(x0 + 1, xs_sorted[int(len(xs_sorted) * 0.98)])
    y0 = ys_sorted[int(len(ys_sorted) * 0.02)]
    y1 = max(y0 + 1, ys_sorted[int(len(ys_sorted) * 0.98)])

    # Brightness normalization (85th percentile channel value)
    lum_vals = sorted(max(r, g, b) for _, _, r, g, b in fg_pixels)
    scale = max(90.0, float(lum_vals[int(len(lum_vals) * 0.85)]))

    hist = [0.0] * 12
    # 3x3 spatial cells: [sumR, sumG, sumB, fgCount, totalCount]
    cells = [[0.0, 0.0, 0.0, 0, 0] for _ in range(9)]

    bw = max(1, x1 - x0 + 1)
    bh = max(1, y1 - y0 + 1)

    for y in range(y0, min(h, y1 + 1)):
        cy = min(2, int(((y - y0) / bh) * 3))
        for x in range(x0, min(w, x1 + 1)):
            cx = min(2, int(((x - x0) / bw) * 3))
            cidx = cy * 3 + cx
            r, g, b, a = px[x, y]
            cells[cidx][4] += 1
            if a > 48:
                nr = min(1.0, r / scale)
                ng = min(1.0, g / scale)
                nb = min(1.0, b / scale)
                b_idx = color_bin_index(nr, ng, nb)
                hist[b_idx] += 1.0
                cells[cidx][0] += nr
                cells[cidx][1] += ng
                cells[cidx][2] += nb
                cells[cidx][3] += 1

    # L2-normalize histogram to 0..100 integers
    h_norm = math.sqrt(sum(v * v for v in hist)) or 1.0
    hist_q = [int(round((v / h_norm) * 100)) for v in hist]

    spatial_q = []
    for sr, sg, sb, fgc, totc in cells:
        if fgc > 0:
            spatial_q.extend([
                int(round((sr / fgc) * 100)),
                int(round((sg / fgc) * 100)),
                int(round((sb / fgc) * 100)),
                int(round((fgc / max(1, totc)) * 100)),
            ])
        else:
            spatial_q.extend([0, 0, 0, 0])

    return hist_q + spatial_q


def fetch_and_sig(poke_id: str, sprite_num: int):
    url = f"{SPRITE_BASE}{sprite_num}.png"
    req = urllib.request.Request(url, headers={"User-Agent": "PokeBattleToolSigBuilder/1.0"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = resp.read()
    img = Image.open(io.BytesIO(data))
    return poke_id, compute_signature_from_rgba(img)


def main():
    dex = json.loads((DATA_DIR / "dex.json").read_text(encoding="utf-8"))
    stats = json.loads((DATA_DIR / "stats-latest.json").read_text(encoding="utf-8"))

    # Prioritize all ranked SV BSS Pokémon + all high-BST (BST >= 470) Pokémon across the dex
    target_ids = []
    seen = set()
    for p in stats["pokemon"]:
        if p["id"] in dex["pokemon"]:
            target_ids.append(p["id"])
            seen.add(p["id"])

    for pid, pinfo in dex["pokemon"].items():
        if pid in seen:
            continue
        bst = sum(pinfo["bs"])
        if bst >= 485:
            target_ids.append(pid)
            seen.add(pid)

    print(f"Computing visual signatures for {len(target_ids)} Pokémon sprites...")
    sigs = {}
    with ThreadPoolExecutor(max_workers=32) as pool:
        futures = {
            pool.submit(fetch_and_sig, pid, dex["pokemon"][pid]["sprite"]): pid
            for pid in target_ids
        }
        for fut in as_completed(futures):
            pid = futures[fut]
            try:
                _, vec = fut.result()
                if vec:
                    sigs[pid] = vec
            except Exception as exc:
                print(f"Skip {pid}: {exc}")

    # Maintain deterministic order
    ordered_sigs = {pid: sigs[pid] for pid in target_ids if pid in sigs}
    out_file = DATA_DIR / "sprite-sigs.json"
    out_file.write_text(json.dumps({"v": 1, "sigs": ordered_sigs}, separators=(",", ":")), encoding="utf-8")
    print(f"Saved {len(ordered_sigs)} signatures to {out_file} ({out_file.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
