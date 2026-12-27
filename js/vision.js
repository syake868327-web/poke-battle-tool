/**
 * 100% API-Key-Free Browser-Native Pokémon SV Team Vision & OCR Engine (v3)
 * Features:
 * 1. Drift-Free Live Camera Guide Capture (exact video-rect to guide-rect projection, zero aspect stretch)
 * 2. SV Red-Header / White-Card Opponent Auto-Detector (works on handheld portrait photos & full 16:9 screens)
 * 3. 2D Separable LCD Vignetting Compensation + Left-Blob Icon Isolator (strips Lv.50 pills & ♂/♀ icons!)
 * 4. Official Pokémon Scarlet & Violet In-Game 2D Menu Icon Matching across ALL 797 SV Pokémon (113-byte vectors)
 * 5. Direct Touch/Mouse Free-Drag Bounding Box Selection + Optional Local Japanese OCR
 */

const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';

export const LAYOUT_PRESETS = {
  'auto': { key: 'auto', label: '✨ 自動検出', cols: 1, rows: 6 },
  'col-6': { key: 'col-6', label: '縦6体', cols: 1, rows: 6, x: 0.14, y: 0.10, w: 0.72, h: 0.82 },
  'grid-2x3': { key: 'grid-2x3', label: '2列×3段', cols: 2, rows: 3, x: 0.06, y: 0.12, w: 0.88, h: 0.78 },
  'row-6': { key: 'row-6', label: '横6体', cols: 6, rows: 1, x: 0.04, y: 0.24, w: 0.92, h: 0.52 },
};

let spriteSigsCache = null; // { v: 3, dim: 113, ids: string[], data: Uint8Array }
let tesseractWorkerPromise = null;

function decodeBase64ToUint8(b64) {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function loadSpriteSignatures() {
  if (spriteSigsCache) return spriteSigsCache;
  const res = await fetch('./data/sprite-sigs.json');
  if (!res.ok) throw new Error('スプライト特徴量データの読み込みに失敗しました');
  const json = await res.json();
  if (json.v === 3 && json.b64 && Array.isArray(json.ids)) {
    spriteSigsCache = {
      v: 3,
      dim: json.dim || 113,
      ids: json.ids,
      data: decodeBase64ToUint8(json.b64),
    };
  } else {
    spriteSigsCache = { v: 2, sigs: json.sigs || {} };
  }
  return spriteSigsCache;
}

export function loadImageElement(fileOrBlobOrUrl) {
  return new Promise((resolve, reject) => {
    const isStr = typeof fileOrBlobOrUrl === 'string';
    const url = isStr ? fileOrBlobOrUrl : URL.createObjectURL(fileOrBlobOrUrl);
    const img = new Image();
    img.onload = () => {
      if (!isStr) URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      if (!isStr) URL.revokeObjectURL(url);
      reject(new Error('画像の読み込みに失敗しました'));
    };
    img.src = url;
  });
}

function renderResizedCanvas(imgOrCanvas, maxDim) {
  let w = imgOrCanvas.naturalWidth || imgOrCanvas.videoWidth || imgOrCanvas.width;
  let h = imgOrCanvas.naturalHeight || imgOrCanvas.videoHeight || imgOrCanvas.height;
  if (w > maxDim || h > maxDim) {
    const scale = maxDim / Math.max(w, h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(imgOrCanvas, 0, 0, w, h);
  return canvas;
}

export async function preparePhotoCanvas(fileOrBlob) {
  const img = await loadImageElement(fileOrBlob);
  const workCanvas = renderResizedCanvas(img, 1080);
  const thumbCanvas = renderResizedCanvas(img, 260);
  return {
    canvas: workCanvas,
    visionDataUrl: workCanvas.toDataURL('image/jpeg', 0.85),
    thumbDataUrl: thumbCanvas.toDataURL('image/jpeg', 0.74),
    width: workCanvas.width,
    height: workCanvas.height,
  };
}

/**
 * Drift-free live video capture:
 * Maps the exact rendered pixel position of `guideEl` inside `videoEl` into the native
 * video frame coordinates (accounting for any CSS scaling or object-fit), ensuring 0px
 * alignment offset on both portrait smartphones and landscape desktops!
 */
export function captureCanvasFromVideo(videoEl, guideEl = null) {
  const vw = videoEl.videoWidth || 1280;
  const vh = videoEl.videoHeight || 720;

  let lockedRegion = null;
  if (guideEl && videoEl.clientWidth > 0 && videoEl.clientHeight > 0) {
    const vRect = videoEl.getBoundingClientRect();
    const gRect = guideEl.getBoundingClientRect();
    const fit = getComputedStyle(videoEl).objectFit || 'contain';

    let visX = 0;
    let visY = 0;
    let visW = vw;
    let visH = vh;

    const vidAspect = vw / vh;
    const boxAspect = vRect.width / vRect.height;

    if (fit === 'cover') {
      if (vidAspect > boxAspect) {
        visW = vh * boxAspect;
        visX = (vw - visW) / 2;
      } else {
        visH = vw / boxAspect;
        visY = (vh - visH) / 2;
      }
    }

    // Relative position of guide box inside the rendered video box
    let relX = (gRect.left - vRect.left) / vRect.width;
    let relY = (gRect.top - vRect.top) / vRect.height;
    let relW = gRect.width / vRect.width;
    let relH = gRect.height / vRect.height;

    if (fit === 'contain') {
      let drawW = vRect.width;
      let drawH = vRect.height;
      let offX = 0;
      let offY = 0;
      if (vidAspect > boxAspect) {
        drawH = vRect.width / vidAspect;
        offY = (vRect.height - drawH) / 2;
      } else {
        drawW = vRect.height * vidAspect;
        offX = (vRect.width - drawW) / 2;
      }
      relX = (gRect.left - (vRect.left + offX)) / Math.max(1, drawW);
      relY = (gRect.top - (vRect.top + offY)) / Math.max(1, drawH);
      relW = gRect.width / Math.max(1, drawW);
      relH = gRect.height / Math.max(1, drawH);
    }

    const sx = (visX + relX * visW) / vw;
    const sy = (visY + relY * visH) / vh;
    const sw = (relW * visW) / vw;
    const sh = (relH * visH) / vh;

    const cx = Math.max(0, Math.min(0.95, sx));
    const cy = Math.max(0, Math.min(0.95, sy));
    const cw = Math.max(0.05, Math.min(1 - cx, sw));
    const ch = Math.max(0.05, Math.min(1 - cy, sh));

    lockedRegion = { cols: 1, rows: 6, x: cx, y: cy, w: cw, h: ch };
  }

  const workCanvas = renderResizedCanvas(videoEl, 1080);
  const thumbCanvas = renderResizedCanvas(videoEl, 260);
  return {
    canvas: workCanvas,
    visionDataUrl: workCanvas.toDataURL('image/jpeg', 0.85),
    thumbDataUrl: thumbCanvas.toDataURL('image/jpeg', 0.74),
    width: workCanvas.width,
    height: workCanvas.height,
    lockedRegion,
  };
}

/* ==========================================================================
   SV Opponent Card Auto-Detector (Red Header + White 6-Row Panel)
   ========================================================================== */

function computeDownscaledImage(canvas, maxDim = 160) {
  const scale = Math.min(1, maxDim / Math.max(1, canvas.width, canvas.height));
  const sw = Math.max(24, Math.round(canvas.width * scale));
  const sh = Math.max(24, Math.round(canvas.height * scale));
  const tmp = document.createElement('canvas');
  tmp.width = sw;
  tmp.height = sh;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, sw, sh);
  const { data } = ctx.getImageData(0, 0, sw, sh);
  return { sw, sh, data };
}

/**
 * Primary detector specifically tuned for Pokémon Scarlet & Violet Team Preview cards:
 * - Portrait smartphone photos filling the frame with the opponent's red-bordered white card
 * - Full 16:9 Switch screenshots/photos (picks the right-hand opponent card automatically)
 * - Fallback to generic screen/foreground detector for non-standard screenshots (e.g. Rental Team / dark UI)
 */
export function autoDetectOpponentRegion(canvas) {
  const { sw, sh, data } = computeDownscaledImage(canvas, 160);
  const aspect = sw / Math.max(1, sh);

  // Case 1: Very wide horizontal strip of 6 icons
  if (aspect > 2.4) {
    return {
      cols: 6,
      rows: 1,
      x: 0.03,
      y: 0.12,
      w: 0.94,
      h: 0.76,
      autoLabel: '横1列6体を自動検出しました',
    };
  }

  // Case 2: SV Opponent White Card Detector (works on both handheld portrait & 16:9 Switch photos!)
  const isWhite = new Uint8Array(sw * sh);
  const isRed = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const p = y * sw + x;
      const i = p * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const sat = mx > 0 ? (mx - mn) / mx : 0;
      if (mx >= 85 && sat <= 0.15) isWhite[p] = 1;
      if (r >= 80 && r - g >= 18 && r - b >= 18) isRed[p] = 1;
    }
  }

  const sx0 = aspect >= 1.15 ? Math.floor(sw * 0.45) : 0;
  const colWhite = new Int32Array(sw);
  let maxColW = 0;
  for (let x = sx0; x < sw; x++) {
    let cnt = 0;
    for (let y = 0; y < sh; y++) cnt += isWhite[y * sw + x];
    colWhite[x] = cnt;
    if (cnt > maxColW) maxColW = cnt;
  }

  if (maxColW >= sh * 0.30) {
    let wx0 = sx0;
    while (wx0 < sw - 1 && colWhite[wx0] < maxColW * 0.55) wx0++;
    let wx1 = sw - 1;
    while (wx1 > wx0 && colWhite[wx1] < maxColW * 0.55) wx1--;
    const cardW = Math.max(1, wx1 - wx0 + 1);

    let bestStart = 0;
    let bestEnd = -1;
    let curStart = -1;

    for (let y = 0; y <= sh; y++) {
      let ok = false;
      if (y < sh) {
        let wc = 0;
        let rc = 0;
        for (let x = wx0; x <= wx1; x++) {
          const p = y * sw + x;
          wc += isWhite[p];
          rc += isRed[p];
        }
        ok = wc >= cardW * 0.34 && rc < cardW * 0.22;
      }
      if (ok && curStart < 0) {
        curStart = y;
      } else if (!ok && curStart >= 0) {
        if (y - 1 - curStart > bestEnd - bestStart) {
          bestStart = curStart;
          bestEnd = y - 1;
        }
        curStart = -1;
      }
    }

    const cardH = bestEnd - bestStart + 1;
    if (cardW >= sw * 0.15 && cardH >= sh * 0.35) {
      return {
        cols: 1,
        rows: 6,
        x: wx0 / sw,
        y: bestStart / sh,
        w: cardW / sw,
        h: cardH / sh,
        autoLabel: 'SV相手パーティ枠から6体を自動検出しました（ズレたら写真上をなぞって調整可）',
      };
    }
  }

  // Case 3: Generic fallback for dark-background / custom screenshots
  return {
    cols: 1,
    rows: 6,
    x: aspect >= 1.15 ? 0.54 : 0.14,
    y: 0.12,
    w: aspect >= 1.15 ? 0.34 : 0.72,
    h: 0.80,
    autoLabel: '縦6体エリアを設定しました（ズレたら写真上をなぞって調整可）',
  };
}

/* ==========================================================================
   2D Separable LCD Background Removal + Left-Blob Icon Isolator + v3 Matcher
   ========================================================================== */

function rgbToHsvDeg(r, g, b) {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const diff = mx - mn;
  let h = 0;
  if (diff >= 1e-6) {
    if (mx === r) h = (60 * ((g - b) / diff) + 360) % 360;
    else if (mx === g) h = (60 * ((b - r) / diff) + 120) % 360;
    else h = (60 * ((r - g) / diff) + 240) % 360;
  }
  const s = mx < 1e-6 ? 0 : diff / mx;
  return [h, s, mx];
}

function colorBinIndex(r, g, b) {
  const [h, s, v] = rgbToHsvDeg(r, g, b);
  if (s < 0.15) {
    if (v < 0.30) return 0;
    if (v < 0.72) return 1;
    return 2;
  }
  if (s < 0.42 && v < 0.64 && (h < 52 || h >= 332)) return 3;
  if (h < 22 || h >= 340) return 4;
  if (h < 48) return 5;
  if (h < 76) return 6;
  if (h < 160) return 7;
  if (h < 205) return 8;
  if (h < 255) return 9;
  if (h < 300) return 10;
  return 11;
}

/**
 * Fast 3x3 box blur on an RGBA buffer to suppress smartphone LCD moire pixel grids.
 */
function boxBlurRgba3x3(src, w, h) {
  const dst = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < h - 1 ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < w - 1 ? x + 1 : w - 1;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      const rows = [ym, y, yp];
      const cols = [xm, x, xp];
      for (let ry = 0; ry < 3; ry++) {
        const ro = rows[ry] * w;
        for (let rx = 0; rx < 3; rx++) {
          const i = (ro + cols[rx]) * 4;
          sr += src[i];
          sg += src[i + 1];
          sb += src[i + 2];
        }
      }
      const o = (y * w + x) * 4;
      dst[o] = (sr / 9) | 0;
      dst[o + 1] = (sg / 9) | 0;
      dst[o + 2] = (sb / 9) | 0;
      dst[o + 3] = 255;
    }
  }
  return dst;
}

function percentileVal(arr, frac) {
  if (!arr.length) return 180;
  arr.sort((a, b) => a - b);
  return arr[Math.min(arr.length - 1, Math.max(0, Math.floor(arr.length * frac)))];
}

/**
 * Isolates the Pokémon icon inside a slot (stripping Lv.50 gray pills, ♂/♀ circles,
 * red borders, and LCD brightness gradients) and computes its 113-byte v3 feature vector.
 */
function extractIconAndSignatureV3(imageData, absX, absY) {
  const { width: rw, height: rh, data: rawData } = imageData;
  if (rw < 12 || rh < 12) {
    return { sig: null, iconBox: { x: absX, y: absY, w: rw, h: rh } };
  }

  const data = boxBlurRgba3x3(rawData, rw, rh);
  const yPad = Math.max(2, Math.floor(rh * 0.04));
  const xStart = Math.max(1, Math.floor(rw * 0.02));
  const xEnd = Math.max(xStart + 4, rw - Math.floor(rw * 0.02));

  // 1. Per-row background (78th percentile along x = clean card background, immune to icon & Lv.50)
  const rowBgR = new Float32Array(rh);
  const rowBgG = new Float32Array(rh);
  const rowBgB = new Float32Array(rh);
  const stepX = Math.max(1, Math.floor((xEnd - xStart) / 48));
  for (let dy = 0; dy < rh; dy++) {
    const rs = [];
    const gs = [];
    const bs = [];
    const ro = dy * rw;
    for (let dx = xStart; dx < xEnd; dx += stepX) {
      const i = (ro + dx) * 4;
      rs.push(data[i]);
      gs.push(data[i + 1]);
      bs.push(data[i + 2]);
    }
    rowBgR[dy] = percentileVal(rs, 0.78);
    rowBgG[dy] = percentileVal(gs, 0.78);
    rowBgB[dy] = percentileVal(bs, 0.78);
  }

  const sRowR = new Float32Array(rh);
  const sRowG = new Float32Array(rh);
  const sRowB = new Float32Array(rh);
  for (let dy = 0; dy < rh; dy++) {
    const y0 = Math.max(0, dy - 6);
    const y1 = Math.min(rh - 1, dy + 6);
    const n = y1 - y0 + 1;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let k = y0; k <= y1; k++) {
      sr += rowBgR[k];
      sg += rowBgG[k];
      sb += rowBgB[k];
    }
    sRowR[dy] = sr / n;
    sRowG[dy] = sg / n;
    sRowB[dy] = sb / n;
  }

  // 2. Per-column horizontal shading multiplier relative to sRow
  const colMulR = new Float32Array(rw);
  const colMulG = new Float32Array(rw);
  const colMulB = new Float32Array(rw);
  const stepY = Math.max(1, Math.floor((rh - 2 * yPad) / 28));
  for (let dx = 0; dx < rw; dx++) {
    const mRs = [];
    const mGs = [];
    const mBs = [];
    for (let dy = yPad; dy < rh - yPad; dy += stepY) {
      const i = (dy * rw + dx) * 4;
      mRs.push(data[i] / Math.max(40, sRowR[dy]));
      mGs.push(data[i + 1] / Math.max(40, sRowG[dy]));
      mBs.push(data[i + 2] / Math.max(40, sRowB[dy]));
    }
    colMulR[dx] = percentileVal(mRs, 0.78);
    colMulG[dx] = percentileVal(mGs, 0.78);
    colMulB[dx] = percentileVal(mBs, 0.78);
  }

  const sColR = new Float32Array(rw);
  const sColG = new Float32Array(rw);
  const sColB = new Float32Array(rw);
  const rad = Math.max(6, Math.floor(rw * 0.04));
  for (let dx = 0; dx < rw; dx++) {
    let x0 = Math.max(xStart, dx - rad);
    let x1 = Math.min(xEnd - 1, dx + rad);
    if (x1 < x0) {
      x0 = dx;
      x1 = dx;
    }
    const n = x1 - x0 + 1;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let k = x0; k <= x1; k++) {
      sr += colMulR[k];
      sg += colMulG[k];
      sb += colMulB[k];
    }
    sColR[dx] = sr / n;
    sColG[dx] = sg / n;
    sColB[dx] = sb / n;
  }

  // 3. Trim any red top/bottom card border rows accidentally caught in slice
  let effY0 = yPad;
  let effY1 = rh - yPad;
  while (effY1 > effY0 + 16) {
    const rr = rowBgR[effY1 - 1];
    if (rr - rowBgG[effY1 - 1] >= 16 && rr - rowBgB[effY1 - 1] >= 16) effY1--;
    else break;
  }
  while (effY0 < effY1 - 16) {
    const rr = rowBgR[effY0];
    if (rr - rowBgG[effY0] >= 16 && rr - rowBgB[effY0] >= 16) effY0++;
    else break;
  }

  // 4. Foreground mask using 2D separable local background
  const mask = new Uint8Array(rw * rh);
  const colCnt = new Int32Array(rw);
  for (let dy = effY0; dy < effY1; dy++) {
    const rr = sRowR[dy];
    const rg = sRowG[dy];
    const rb = sRowB[dy];
    const ro = dy * rw;
    for (let dx = xStart; dx < xEnd; dx++) {
      const br = rr * sColR[dx];
      const bg = rg * sColG[dx];
      const bb = rb * sColB[dx];
      const i = (ro + dx) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const d = Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb);
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const bgChroma = Math.max(br, bg, bb) - Math.min(br, bg, bb);
      const thr = Math.max(44, (br + bg + bb) * 0.145);
      if (d >= thr || (chroma - bgChroma >= 24 && d >= thr * 0.45)) {
        mask[ro + dx] = 1;
        colCnt[dx]++;
      }
    }
  }

  // 5. Left-Blob Icon Isolator (runs automatically when row is wider than 1.6x height so Lv.50 & ♂/♀ are stripped!)
  let bx0 = xStart;
  let bx1 = xEnd - 1;
  if (rw > rh * 1.6) {
    const minColPx = Math.max(3, Math.floor(rh * 0.055));
    const gapTol = Math.max(4, Math.floor(rw * 0.02));
    let inBlob = false;
    let gap = 0;
    for (let dx = xStart; dx < xEnd; dx++) {
      if (colCnt[dx] >= minColPx) {
        if (!inBlob) {
          inBlob = true;
          bx0 = dx;
        }
        bx1 = dx;
        gap = 0;
      } else if (inBlob) {
        gap++;
        if (gap > gapTol) {
          if (bx1 - bx0 >= Math.floor(rh * 0.22)) {
            break;
          } else {
            inBlob = false;
            gap = 0;
          }
        }
      }
    }
    if (rw > rh * 2.2 && bx1 - bx0 > Math.floor(rh * 1.75)) {
      const s0 = Math.min(xEnd - 1, bx0 + Math.floor(rh * 0.45));
      const s1 = Math.min(xEnd - 1, bx0 + Math.floor(rh * 1.65));
      if (s1 > s0) {
        let bestK = s1;
        let minC = Infinity;
        for (let k = s0; k <= s1; k++) {
          if (colCnt[k] < minC) {
            minC = colCnt[k];
            bestK = k;
          }
        }
        bx1 = bestK;
      }
    }
  }

  const xs = [];
  const ys = [];
  for (let dy = effY0; dy < effY1; dy++) {
    const ro = dy * rw;
    for (let dx = bx0; dx <= bx1; dx++) {
      if (mask[ro + dx]) {
        xs.push(dx);
        ys.push(dy);
      }
    }
  }

  if (xs.length < 16) {
    return { sig: null, iconBox: { x: absX, y: absY, w: rw, h: rh } };
  }

  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);
  const ix0 = xs[Math.floor(xs.length * 0.01)];
  const ix1 = Math.max(ix0 + 1, xs[Math.floor(xs.length * 0.99)]);
  const iy0 = ys[Math.floor(ys.length * 0.01)];
  const iy1 = Math.max(iy0 + 1, ys[Math.floor(ys.length * 0.99)]);
  const bw = ix1 - ix0 + 1;
  const bh = iy1 - iy0 + 1;

  // 6. Exterior flood-fill from icon bbox border (preserves white bodies like Chien-Pao, Froslass, Glalie!)
  const iw = bw + 2;
  const ih = bh + 2;
  const ext = new Uint8Array(iw * ih);
  const qx = new Int32Array(iw * ih);
  const qy = new Int32Array(iw * ih);
  let head = 0;
  let tail = 0;
  const pushQ = (x, y) => {
    const idx = y * iw + x;
    if (!ext[idx]) {
      ext[idx] = 1;
      qx[tail] = x;
      qy[tail] = y;
      tail++;
    }
  };
  for (let x = 0; x < iw; x++) {
    pushQ(x, 0);
    pushQ(x, ih - 1);
  }
  for (let y = 1; y < ih - 1; y++) {
    pushQ(0, y);
    pushQ(iw - 1, y);
  }
  while (head < tail) {
    const cx = qx[head];
    const cy = qy[head];
    head++;
    const nbrs = [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ];
    for (let k = 0; k < 4; k++) {
      const nx = nbrs[k][0];
      const ny = nbrs[k][1];
      if (nx >= 0 && nx < iw && ny >= 0 && ny < ih && !ext[ny * iw + nx]) {
        const mx = ix0 + nx - 1;
        const my = iy0 + ny - 1;
        if (mx >= 0 && mx < rw && my >= 0 && my < rh) {
          if (!mask[my * rw + mx]) pushQ(nx, ny);
        } else {
          pushQ(nx, ny);
        }
      }
    }
  }

  // 7. Compute 113-byte v3 feature vector with local background white-balance & slight LCD chroma recovery
  const aspectQ = Math.max(10, Math.min(120, Math.round((bw / bh) * 40)));
  const hist = new Float64Array(12);
  const cells = Array.from({ length: 25 }, () => [0, 0, 0, 0, 0]);

  for (let dy = iy0; dy <= iy1; dy++) {
    const cyCell = Math.min(4, Math.floor(((dy - iy0) / bh) * 5));
    const rr = sRowR[dy];
    const rg = sRowG[dy];
    const rb = sRowB[dy];
    const ro = dy * rw;
    for (let dx = ix0; dx <= ix1; dx++) {
      const cxCell = Math.min(4, Math.floor(((dx - ix0) / bw) * 5));
      const cidx = cyCell * 5 + cxCell;
      cells[cidx][4]++;
      if (!ext[(dy - iy0 + 1) * iw + (dx - ix0 + 1)]) {
        const wbR = Math.max(70, rr * sColR[dx] * 1.04);
        const wbG = Math.max(70, rg * sColG[dx] * 1.04);
        const wbB = Math.max(70, rb * sColB[dx] * 1.04);
        const i = (ro + dx) * 4;
        let nr = Math.min(1, data[i] / wbR);
        let ng = Math.min(1, data[i + 1] / wbG);
        let nb = Math.min(1, data[i + 2] / wbB);
        const lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
        nr = Math.max(0, Math.min(1, lum + (nr - lum) * 1.25));
        ng = Math.max(0, Math.min(1, lum + (ng - lum) * 1.25));
        nb = Math.max(0, Math.min(1, lum + (nb - lum) * 1.25));
        hist[colorBinIndex(nr, ng, nb)]++;
        cells[cidx][0] += nr;
        cells[cidx][1] += ng;
        cells[cidx][2] += nb;
        cells[cidx][3]++;
      }
    }
  }

  let hSq = 0;
  for (let i = 0; i < 12; i++) hSq += hist[i] * hist[i];
  const hNorm = Math.sqrt(hSq) || 1;

  const out = new Uint8Array(113);
  out[0] = aspectQ;
  for (let i = 0; i < 12; i++) out[1 + i] = Math.round((hist[i] / hNorm) * 100);

  let off = 13;
  for (let c = 0; c < 25; c++) {
    const [sr, sg, sb, fgc, totc] = cells[c];
    if (fgc > 0) {
      out[off++] = Math.round((sr / fgc) * 100);
      out[off++] = Math.round((sg / fgc) * 100);
      out[off++] = Math.round((sb / fgc) * 100);
      out[off++] = Math.round((fgc / Math.max(1, totc)) * 100);
    } else {
      out[off++] = 0;
      out[off++] = 0;
      out[off++] = 0;
      out[off++] = 0;
    }
  }

  return {
    sig: out,
    iconBox: { x: absX + ix0, y: absY + iy0, w: bw, h: bh },
  };
}

function scoreSignatureV3(sigA, refBytes, refOffset, usageRank = 0) {
  const aspSim = Math.max(0, 1 - Math.abs(sigA[0] - refBytes[refOffset]) / 24);

  let dot = 0;
  let nA = 0;
  let nB = 0;
  for (let i = 1; i <= 12; i++) {
    const a = sigA[i];
    const b = refBytes[refOffset + i];
    dot += a * b;
    nA += a * a;
    nB += b * b;
  }
  const histSim = dot / (Math.sqrt(nA * nB) || 1);

  let rgbDiff = 0;
  let silDiff = 0;
  let rgbCells = 0;
  for (let c = 0; c < 25; c++) {
    const aOff = 13 + c * 4;
    const bOff = refOffset + aOff;
    const fa = sigA[aOff + 3];
    const fb = refBytes[bOff + 3];
    silDiff += Math.abs(fa - fb);
    if (fa > 8 && fb > 8) {
      rgbDiff +=
        Math.abs(sigA[aOff] - refBytes[bOff]) +
        Math.abs(sigA[aOff + 1] - refBytes[bOff + 1]) +
        Math.abs(sigA[aOff + 2] - refBytes[bOff + 2]);
      rgbCells++;
    } else if (fa > 8 || fb > 8) {
      rgbDiff += 85;
      rgbCells++;
    }
  }
  const silSim = Math.max(0, 1 - silDiff / (25 * 55));
  const rgbSim = Math.max(0, 1 - rgbDiff / Math.max(1, rgbCells) / 130);
  const prior = usageRank > 0 && usageRank <= 180 ? Math.max(0, 1 - usageRank / 180) : 0;

  return 0.20 * aspSim + 0.23 * histSim + 0.28 * rgbSim + 0.23 * silSim + 0.06 * prior;
}

export function computeSlotBoxes(canvasWidth, canvasHeight, region) {
  const { cols, rows, x, y, w, h } = region;
  const rx = Math.round(x * canvasWidth);
  const ry = Math.round(y * canvasHeight);
  const rw = Math.max(24, Math.round(w * canvasWidth));
  const rh = Math.max(24, Math.round(h * canvasHeight));

  const cellW = rw / cols;
  const cellH = rh / rows;
  const boxes = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (boxes.length >= 6) break;
      const bx = Math.max(0, Math.round(rx + c * cellW));
      const by = Math.max(0, Math.round(ry + r * cellH));
      const bw = Math.max(12, Math.min(canvasWidth - bx, Math.round(cellW)));
      const bh = Math.max(12, Math.min(canvasHeight - by, Math.round(cellH)));
      boxes.push({ x: bx, y: by, w: bw, h: bh });
    }
  }
  return boxes;
}

/**
 * Renders a crisp 1:1 square thumbnail centered on the isolated Pokémon icon
 * with ZERO aspect-ratio distortion!
 */
function renderSquareIconCropUrl(canvas, iconBox) {
  const side = Math.max(iconBox.w, iconBox.h);
  const paddedSide = Math.round(side * 1.24);
  const cx = iconBox.x + iconBox.w / 2;
  const cy = iconBox.y + iconBox.h / 2;
  const sx = Math.max(0, Math.min(canvas.width - 1, Math.round(cx - paddedSide / 2)));
  const sy = Math.max(0, Math.min(canvas.height - 1, Math.round(cy - paddedSide / 2)));
  const sw = Math.max(1, Math.min(canvas.width - sx, paddedSide));
  const sh = Math.max(1, Math.min(canvas.height - sy, paddedSide));

  const tc = document.createElement('canvas');
  tc.width = 72;
  tc.height = 72;
  const tctx = tc.getContext('2d');
  tctx.fillStyle = '#e2e8f0';
  tctx.fillRect(0, 0, 72, 72);

  // Preserve exact aspect ratio inside 72x72 square (never stretch!)
  const fitScale = Math.min(72 / sw, 72 / sh);
  const dw = Math.round(sw * fitScale);
  const dh = Math.round(sh * fitScale);
  const dx = Math.round((72 - dw) / 2);
  const dy = Math.round((72 - dh) / 2);
  tctx.drawImage(canvas, sx, sy, sw, sh, dx, dy, dw, dh);
  return tc.toDataURL('image/jpeg', 0.84);
}

export function matchSixSlotsVisually({ canvas, region, sigs, dexPokemon, rankMap }) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const boxes = computeSlotBoxes(canvas.width, canvas.height, region);
  const isV3 = sigs?.v === 3 && sigs.data instanceof Uint8Array;
  const dim = sigs?.dim || 113;
  const refIds = isV3 ? sigs.ids : [];
  const refBytes = isV3 ? sigs.data : null;

  const usedSpeciesNums = new Set();
  const slots = [];

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const imgData = ctx.getImageData(b.x, b.y, b.w, b.h);
    const { sig: slotSig, iconBox } = extractIconAndSignatureV3(imgData, b.x, b.y);
    const cropUrl = renderSquareIconCropUrl(canvas, iconBox);

    const scored = [];
    if (slotSig && isV3) {
      for (let j = 0; j < refIds.length; j++) {
        const pid = refIds[j];
        const pInfo = dexPokemon[pid];
        if (!pInfo) continue;
        const rnk = rankMap.get(pid) ?? 0;
        const sc = scoreSignatureV3(slotSig, refBytes, j * dim, rnk);
        scored.push({ id: pid, num: pInfo.num, score: sc });
      }
      scored.sort((a, b) => b.score - a.score);
    }

    const candidates = [];
    const candNums = new Set();
    let bestId = null;

    for (const item of scored) {
      if (!bestId && !usedSpeciesNums.has(item.num)) {
        bestId = item.id;
        usedSpeciesNums.add(item.num);
      }
      if (!candNums.has(item.num)) {
        candNums.add(item.num);
        candidates.push(item.id);
        if (candidates.length >= 5) break;
      }
    }

    if (!bestId) bestId = candidates[0] || 'koraidon';
    const orderedCands = [bestId, ...candidates.filter((c) => c !== bestId)].slice(0, 5);

    slots.push({
      slotIndex: i,
      box: b,
      iconBox,
      cropUrl,
      pickedId: bestId,
      candidates: orderedCands,
    });
  }

  return slots;
}

/* ==========================================================================
   Progressive Local Japanese OCR (Tesseract.js CDN, Zero API Key)
   ========================================================================== */

function normalizeOcrKana(str) {
  return String(str || '')
    .normalize('NFKC')
    .replace(/[\u3041-\u3096]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60))
    .replace(/[一ー―─━ｰ]/g, 'ー')
    .replace(/口/g, 'ロ')
    .replace(/力/g, 'カ')
    .replace(/二/g, 'ニ')
    .replace(/八/g, 'ハ')
    .replace(/工/g, 'エ')
    .replace(/夕/g, 'タ')
    .replace(/[^ァ-ヶーA-Za-z0-9♀♂]/g, '');
}

function bigrams(s) {
  const out = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

function diceSimilarity(a, b) {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bgA = bigrams(a);
  const bgB = bigrams(b);
  const counts = new Map();
  for (const g of bgA) counts.set(g, (counts.get(g) || 0) + 1);
  let inter = 0;
  for (const g of bgB) {
    const c = counts.get(g) || 0;
    if (c > 0) {
      inter++;
      counts.set(g, c - 1);
    }
  }
  return (2 * inter) / (bgA.length + bgB.length);
}

async function ensureTesseractLoaded() {
  if (window.Tesseract) return window.Tesseract;
  await new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${TESSERACT_CDN}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('OCR script load failed')));
      return;
    }
    const s = document.createElement('script');
    s.src = TESSERACT_CDN;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('OCR CDN unreachable'));
    document.head.appendChild(s);
  });
  return window.Tesseract;
}

async function getOcrWorker() {
  if (!tesseractWorkerPromise) {
    tesseractWorkerPromise = (async () => {
      const Tesseract = await ensureTesseractLoaded();
      return await Tesseract.createWorker('jpn');
    })().catch((err) => {
      tesseractWorkerPromise = null;
      throw err;
    });
  }
  return tesseractWorkerPromise;
}

export async function detectPokemonNamesViaLocalOcr(canvas, dexPokemon, rankMap) {
  const worker = await getOcrWorker();
  const ocrCanvas = document.createElement('canvas');
  ocrCanvas.width = canvas.width;
  ocrCanvas.height = canvas.height;
  const octx = ocrCanvas.getContext('2d');
  octx.filter = 'grayscale(100%) contrast(155%)';
  octx.drawImage(canvas, 0, 0);

  const { data } = await worker.recognize(ocrCanvas);
  const lines = data?.lines || [];
  if (!lines.length) return [];

  const candidatesPool = Object.values(dexPokemon)
    .map((p) => ({
      id: p.id,
      num: p.num,
      kata: normalizeOcrKana(p.baseJa || p.ja.replace(/\(.*\)/, '')),
      rank: rankMap.get(p.id) || 9999,
    }))
    .filter((p) => p.kata.length >= 3)
    .sort((a, b) => a.rank - b.rank);

  const hits = [];
  for (const ln of lines) {
    const cleanLine = normalizeOcrKana(ln.text);
    if (cleanLine.length < 3) continue;
    const bbox = ln.bbox || { x0: 0, y0: 0, x1: 0, y1: 0 };
    const cx = (bbox.x0 + bbox.x1) / 2;
    const cy = (bbox.y0 + bbox.y1) / 2;

    let bestMatch = null;
    let bestScore = 0;

    for (const cand of candidatesPool) {
      if (cleanLine.includes(cand.kata)) {
        const sc = 0.96 + Math.min(0.04, cand.kata.length * 0.005);
        if (sc > bestScore) {
          bestScore = sc;
          bestMatch = cand;
        }
        continue;
      }
      const L = cand.kata.length;
      if (cleanLine.length >= L - 1) {
        for (let start = 0; start <= Math.max(0, cleanLine.length - L + 1); start++) {
          const sub = cleanLine.slice(start, start + L);
          const sim = diceSimilarity(sub, cand.kata);
          if (sim >= 0.78 && sim > bestScore) {
            bestScore = sim;
            bestMatch = cand;
          }
        }
      }
    }

    if (bestMatch) {
      hits.push({ id: bestMatch.id, num: bestMatch.num, score: bestScore, cx, cy });
    }
  }

  // Only override visual match if OCR actually found >= 3 real Pokémon names
  // (Team Preview photos only have trainer name like ワタル + Lv.50, not Pokémon names!)
  let filtered = hits;
  const rightHalfHits = hits.filter((h) => h.cx >= canvas.width * 0.45);
  if (hits.length > 6 && rightHalfHits.length >= 3) {
    filtered = rightHalfHits;
  }

  filtered.sort((a, b) => (Math.abs(a.cy - b.cy) > canvas.height * 0.07 ? a.cy - b.cy : a.cx - b.cx));
  const unique = [];
  const seenNums = new Set();
  for (const h of filtered) {
    if (!seenNums.has(h.num)) {
      seenNums.add(h.num);
      unique.push(h);
      if (unique.length >= 6) break;
    }
  }
  return unique.length >= 3 ? unique : [];
}
