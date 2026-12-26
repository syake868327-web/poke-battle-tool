/**
 * 100% API-Key-Free Browser-Native Pokémon Team Vision & OCR Engine
 * Features:
 * 1. Live Camera Guide Capture (getUserMedia with on-screen 6-slot viewfinder)
 * 2. Automatic Switch Screen & 6-Icon Column Auto-Detector (no fixed-box failures!)
 * 3. Direct Touch/Mouse Free-Drag Bounding Box Selection on any photo
 * 4. Official Pokémon HOME 3D Sprite Perceptual Signature Matching + Local Japanese OCR
 */

const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';

export const LAYOUT_PRESETS = {
  'auto': { key: 'auto', label: '✨ 自動検出', cols: 1, rows: 6 },
  'col-6': { key: 'col-6', label: '縦6体', cols: 1, rows: 6, x: 0.16, y: 0.05, w: 0.68, h: 0.90 },
  'grid-2x3': { key: 'grid-2x3', label: '2列×3段', cols: 2, rows: 3, x: 0.06, y: 0.12, w: 0.88, h: 0.78 },
  'row-6': { key: 'row-6', label: '横6体', cols: 6, rows: 1, x: 0.04, y: 0.24, w: 0.92, h: 0.52 },
};

let spriteSigsCache = null;
let tesseractWorkerPromise = null;

export async function loadSpriteSignatures() {
  if (spriteSigsCache) return spriteSigsCache;
  const res = await fetch('./data/sprite-sigs.json');
  if (!res.ok) throw new Error('スプライト特徴量データの読み込みに失敗しました');
  const json = await res.json();
  spriteSigsCache = json.sigs || {};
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
    visionDataUrl: workCanvas.toDataURL('image/jpeg', 0.84),
    thumbDataUrl: thumbCanvas.toDataURL('image/jpeg', 0.72),
    width: workCanvas.width,
    height: workCanvas.height,
  };
}

export function captureCanvasFromVideo(videoEl, guideRegionNorm) {
  const workCanvas = renderResizedCanvas(videoEl, 1080);
  const thumbCanvas = renderResizedCanvas(videoEl, 260);
  return {
    canvas: workCanvas,
    visionDataUrl: workCanvas.toDataURL('image/jpeg', 0.85),
    thumbDataUrl: thumbCanvas.toDataURL('image/jpeg', 0.72),
    width: workCanvas.width,
    height: workCanvas.height,
    lockedRegion: guideRegionNorm ? { cols: 1, rows: 6, ...guideRegionNorm } : null,
  };
}

/* ==========================================================================
   Automatic Switch Screen + 6-Icon Region Auto-Detector (Zero Fixed-Box Error)
   ========================================================================== */

function computeDownscaledActivityMap(canvas, maxW = 160) {
  const scale = Math.min(1, maxW / Math.max(1, canvas.width));
  const sw = Math.max(24, Math.round(canvas.width * scale));
  const sh = Math.max(24, Math.round(canvas.height * scale));
  const tmp = document.createElement('canvas');
  tmp.width = sw;
  tmp.height = sh;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(canvas, 0, 0, sw, sh);
  const { data } = ctx.getImageData(0, 0, sw, sh);

  const lum = new Float32Array(sw * sh);
  const sat = new Float32Array(sw * sh);
  const edge = new Float32Array(sw * sh);

  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const p = y * sw + x;
      const i = p * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      lum[p] = 0.299 * r + 0.587 * g + 0.114 * b;
      sat[p] = mx > 1 ? ((mx - mn) / mx) * 255 : 0;
    }
  }

  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const p = y * sw + x;
      const gx = Math.abs(lum[p + 1] - lum[p - 1]);
      const gy = Math.abs(lum[p + sw] - lum[p - sw]);
      edge[p] = Math.min(255, gx + gy);
    }
  }

  return { sw, sh, lum, sat, edge, data };
}

/**
 * Automatically locate the bright Switch/Monitor screen inside a real smartphone photo
 * (trims dark room / desk / bezel borders while preserving clean screenshots untouched).
 */
function detectScreenBounds(map) {
  const { sw, sh, lum, sat, edge } = map;

  const rowScore = new Float32Array(sh);
  const colScore = new Float32Array(sw);
  let maxRow = 0;
  let maxCol = 0;

  for (let y = 0; y < sh; y++) {
    let s = 0;
    for (let x = 0; x < sw; x++) {
      const p = y * sw + x;
      // Screen pixels have higher brightness, colorfulness, or crisp UI edges than dark desk/room
      s += lum[p] * 0.65 + sat[p] * 0.45 + edge[p] * 0.35;
    }
    rowScore[y] = s / sw;
    if (rowScore[y] > maxRow) maxRow = rowScore[y];
  }

  for (let x = 0; x < sw; x++) {
    let s = 0;
    for (let y = 0; y < sh; y++) {
      const p = y * sw + x;
      s += lum[p] * 0.65 + sat[p] * 0.45 + edge[p] * 0.35;
    }
    colScore[x] = s / sh;
    if (colScore[x] > maxCol) maxCol = colScore[x];
  }

  const rowThr = maxRow * 0.44;
  const colThr = maxCol * 0.44;

  let y0 = 0;
  while (y0 < sh - 10 && rowScore[y0] < rowThr) y0++;
  let y1 = sh - 1;
  while (y1 > y0 + 10 && rowScore[y1] < rowThr) y1--;

  let x0 = 0;
  while (x0 < sw - 10 && colScore[x0] < colThr) x0++;
  let x1 = sw - 1;
  while (x1 > x0 + 10 && colScore[x1] < colThr) x1--;

  // Only adopt trimmed screen bounds if it forms a reasonable rectangle (>= 28% area)
  const areaRatio = ((x1 - x0) * (y1 - y0)) / (sw * sh);
  if (areaRatio < 0.25) {
    return { x0: 0, y0: 0, x1: sw - 1, y1: sh - 1 };
  }
  return { x0, y0, x1, y1 };
}

/**
 * Automatically locate the 6 opponent Pokémon icons anywhere inside the photo!
 * Works on:
 * - Real smartphone photos of a Switch/TV screen at arbitrary zoom/offset
 * - Full 16:9 Switch screenshots (auto-locks onto right-side opponent column)
 * - Cropped vertical 6-icon photos or wide horizontal 6-icon banners
 */
export function autoDetectOpponentRegion(canvas) {
  const map = computeDownscaledActivityMap(canvas, 160);
  const { sw, sh, sat, edge, data } = map;
  const scr = detectScreenBounds(map);

  const scrW = scr.x1 - scr.x0 + 1;
  const scrH = scr.y1 - scr.y0 + 1;
  const scrAspect = scrW / Math.max(1, scrH);

  // Case 1: Very wide strip (e.g. cropped horizontal row of 6 icons)
  if (scrAspect > 2.4) {
    return {
      cols: 6,
      rows: 1,
      x: scr.x0 / sw,
      y: scr.y0 / sh,
      w: scrW / sw,
      h: scrH / sh,
      autoLabel: '横1列6体を自動検出',
    };
  }

  // Compute local sprite-foreground energy (colorful or high-edge pixels relative to screen's modal background)
  const buckets = new Map();
  for (let y = scr.y0; y <= scr.y1; y += 2) {
    for (let x = scr.x0; x <= scr.x1; x += 2) {
      const i = (y * sw + x) * 4;
      const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
      let acc = buckets.get(key);
      if (!acc) {
        acc = [0, 0, 0, 0];
        buckets.set(key, acc);
      }
      acc[0]++;
      acc[1] += data[i];
      acc[2] += data[i + 1];
      acc[3] += data[i + 2];
    }
  }
  const topBgs = [...buckets.values()]
    .sort((a, b) => b[0] - a[0])
    .slice(0, 2)
    .map((v) => [v[1] / v[0], v[2] / v[0], v[3] / v[0]]);

  const fg = new Float32Array(sw * sh);
  for (let y = scr.y0; y <= scr.y1; y++) {
    for (let x = scr.x0; x <= scr.x1; x++) {
      const p = y * sw + x;
      const i = p * 4;
      let minD = 999;
      for (const bg of topBgs) {
        const d = Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]);
        if (d < minD) minD = d;
      }
      fg[p] = minD >= 42 ? Math.min(255, minD * 0.55 + sat[p] * 0.35 + edge[p] * 0.45) : edge[p] * 0.25;
    }
  }

  // Case 2: Portrait close-up of 6 vertical icons (e.g. user photographed only the opponent column)
  const searchRightHalf = scrAspect >= 1.15;
  const searchX0 = searchRightHalf ? Math.floor(scr.x0 + scrW * 0.48) : scr.x0;
  const searchX1 = scr.x1;
  const searchW = Math.max(8, searchX1 - searchX0 + 1);

  // Find the vertical span [bestY0..bestY1] and horizontal band [bestX0..bestX1]
  // where 6 equally spaced vertical slots ALL contain strong sprite foreground blobs!
  let bestScore = -1;
  let bestBox = {
    x: (scr.x0 + (searchRightHalf ? scrW * 0.58 : scrW * 0.10)) / sw,
    y: (scr.y0 + scrH * 0.12) / sh,
    w: (searchRightHalf ? scrW * 0.30 : scrW * 0.80) / sw,
    h: (scrH * 0.78) / sh,
  };

  // Candidate column widths & heights inside detected screen
  const candWidths = searchRightHalf
    ? [Math.round(scrW * 0.22), Math.round(scrW * 0.28), Math.round(scrW * 0.35)]
    : [Math.round(scrW * 0.55), Math.round(scrW * 0.75), Math.round(scrW * 0.90)];

  const candHeights = [
    Math.round(scrH * 0.66),
    Math.round(scrH * 0.76),
    Math.round(scrH * 0.86),
  ];

  // Build 2D integral image of fg for O(1) box sums
  const stride = sw + 1;
  const integ = new Float64Array((sw + 1) * (sh + 1));
  for (let y = 0; y < sh; y++) {
    let rowSum = 0;
    for (let x = 0; x < sw; x++) {
      rowSum += fg[y * sw + x];
      integ[(y + 1) * stride + (x + 1)] = integ[y * stride + (x + 1)] + rowSum;
    }
  }
  const boxMean = (x0, y0, x1, y1) => {
    const cx0 = Math.max(0, Math.min(sw, x0));
    const cy0 = Math.max(0, Math.min(sh, y0));
    const cx1 = Math.max(cx0 + 1, Math.min(sw, x1));
    const cy1 = Math.max(cy0 + 1, Math.min(sh, y1));
    const sum =
      integ[cy1 * stride + cx1] -
      integ[cy0 * stride + cx1] -
      integ[cy1 * stride + cx0] +
      integ[cy0 * stride + cx0];
    return sum / ((cx1 - cx0) * (cy1 - cy0));
  };

  for (const bw of candWidths) {
    if (bw < 8) continue;
    const stepX = Math.max(2, Math.floor(searchW / 14));
    for (let cx = searchX0; cx + bw <= searchX1 + 1; cx += stepX) {
      for (const bh of candHeights) {
        if (bh < 24) continue;
        const stepY = Math.max(2, Math.floor(scrH / 16));
        for (let cy = scr.y0; cy + bh <= scr.y1 + 1; cy += stepY) {
          // Evaluate 6 vertical sub-slots: all 6 should have strong foreground energy & similar balance
          const cellH = bh / 6;
          let minSlot = Infinity;
          let sumSlot = 0;
          let sumCenterBoost = 0;

          for (let s = 0; s < 6; s++) {
            const sy0 = Math.round(cy + s * cellH);
            const sy1 = Math.round(cy + (s + 1) * cellH);
            const padY = Math.max(1, Math.round(cellH * 0.14));
            const padX = Math.max(1, Math.round(bw * 0.10));
            const inner = boxMean(cx + padX, sy0 + padY, cx + bw - padX, sy1 - padY);
            const border = boxMean(cx, sy0, cx + bw, sy0 + padY);
            if (inner < minSlot) minSlot = inner;
            sumSlot += inner;
            sumCenterBoost += Math.max(0, inner - border * 0.7);
          }

          const avgSlot = sumSlot / 6;
          // Reward high minimum-slot energy (ensures ALL 6 slots contain a Pokémon, not 4 + blank!)
          // and penalize overly tall/wide empty margins
          const score = minSlot * 0.55 + avgSlot * 0.25 + (sumCenterBoost / 6) * 0.20;
          if (score > bestScore) {
            bestScore = score;
            bestBox = {
              x: cx / sw,
              y: cy / sh,
              w: bw / sw,
              h: bh / sh,
            };
          }
        }
      }
    }
  }

  return {
    cols: 1,
    rows: 6,
    ...bestBox,
    autoLabel: searchRightHalf
      ? '画面内の相手6体エリアを自動検出しました（ズレたら写真上をなぞって調整可）'
      : '縦6体エリアを自動検出しました（ズレたら写真上をなぞって調整可）',
  };
}

/* ==========================================================================
   Perceptual HOME 3D Sprite Signature Extraction & Matching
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
  if (s < 0.16) {
    if (v < 0.30) return 0;
    if (v < 0.68) return 1;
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

function extractSlotSignature(imageData) {
  const { width: w, height: h, data } = imageData;
  if (w < 8 || h < 8) return null;

  // Detect top 3 dominant flat (low-gradient) UI background colors
  const buckets = new Map();
  let flatSamples = 0;
  for (let y = 0; y < h; y += 2) {
    const y2 = Math.min(h - 1, y + 2);
    for (let x = 0; x < w; x += 2) {
      const x2 = Math.min(w - 1, x + 2);
      const idx = (y * w + x) * 4;
      const idx2 = (y2 * w + x2) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const grad = Math.abs(r - data[idx2]) + Math.abs(g - data[idx2 + 1]) + Math.abs(b - data[idx2 + 2]);
      flatSamples++;
      if (grad < 22) {
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        let acc = buckets.get(key);
        if (!acc) {
          acc = [0, 0, 0, 0];
          buckets.set(key, acc);
        }
        acc[0] += 1;
        acc[1] += r;
        acc[2] += g;
        acc[3] += b;
      }
    }
  }

  const minBucketCount = Math.max(4, flatSamples * 0.055);
  const topBgs = [...buckets.values()]
    .sort((a, b) => b[0] - a[0])
    .slice(0, 3)
    .filter((v) => v[0] >= minBucketCount)
    .map((v) => [v[1] / v[0], v[2] / v[0], v[3] / v[0]]);

  if (!topBgs.length) {
    topBgs.push([data[0], data[1], data[2]]);
  }

  const inX0 = Math.floor(w * 0.05);
  const inX1 = Math.ceil(w * 0.95);
  const inY0 = Math.floor(h * 0.06);
  const inY1 = Math.ceil(h * 0.94);

  const xs = [];
  const ys = [];
  const fgLums = [];
  const mask = new Uint8Array(w * h);

  for (let y = inY0; y < inY1; y++) {
    for (let x = inX0; x < inX1; x++) {
      const p = y * w + x;
      const idx = p * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      let minD = 9999;
      for (let k = 0; k < topBgs.length; k++) {
        const bg = topBgs[k];
        const d = Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]);
        if (d < minD) minD = d;
      }
      if (minD >= 36) {
        mask[p] = 1;
        xs.push(x);
        ys.push(y);
        fgLums.push(Math.max(r, g, b));
      }
    }
  }

  if (fgLums.length < 16) {
    for (let y = Math.floor(h * 0.22); y < Math.ceil(h * 0.78); y++) {
      for (let x = Math.floor(w * 0.22); x < Math.ceil(w * 0.78); x++) {
        const p = y * w + x;
        const idx = p * 4;
        mask[p] = 1;
        xs.push(x);
        ys.push(y);
        fgLums.push(Math.max(data[idx], data[idx + 1], data[idx + 2]));
      }
    }
  }

  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);
  fgLums.sort((a, b) => a - b);

  const x0 = xs[Math.floor(xs.length * 0.02)] ?? 0;
  const x1 = Math.max(x0 + 1, xs[Math.floor(xs.length * 0.98)] ?? w - 1);
  const y0 = ys[Math.floor(ys.length * 0.02)] ?? 0;
  const y1 = Math.max(y0 + 1, ys[Math.floor(ys.length * 0.98)] ?? h - 1);
  const scale = Math.max(90, fgLums[Math.floor(fgLums.length * 0.85)] || 200);

  const hist = new Float64Array(12);
  const cells = Array.from({ length: 9 }, () => [0, 0, 0, 0, 0]);
  const bw = Math.max(1, x1 - x0 + 1);
  const bh = Math.max(1, y1 - y0 + 1);

  for (let y = y0; y <= y1; y++) {
    const cy = Math.min(2, Math.floor(((y - y0) / bh) * 3));
    for (let x = x0; x <= x1; x++) {
      const cx = Math.min(2, Math.floor(((x - x0) / bw) * 3));
      const cidx = cy * 3 + cx;
      const p = y * w + x;
      cells[cidx][4] += 1;
      if (mask[p]) {
        const idx = p * 4;
        const nr = Math.min(1, data[idx] / scale);
        const ng = Math.min(1, data[idx + 1] / scale);
        const nb = Math.min(1, data[idx + 2] / scale);
        hist[colorBinIndex(nr, ng, nb)] += 1;
        cells[cidx][0] += nr;
        cells[cidx][1] += ng;
        cells[cidx][2] += nb;
        cells[cidx][3] += 1;
      }
    }
  }

  let hSq = 0;
  for (let i = 0; i < 12; i++) hSq += hist[i] * hist[i];
  const hNorm = Math.sqrt(hSq) || 1;
  const out = new Array(48);
  for (let i = 0; i < 12; i++) out[i] = Math.round((hist[i] / hNorm) * 100);

  let off = 12;
  for (let c = 0; c < 9; c++) {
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
  return out;
}

function scoreSignatureSimilarity(sigA, sigB, usageRank = 200) {
  let dot = 0;
  let nA = 0;
  let nB = 0;
  for (let i = 0; i < 12; i++) {
    dot += sigA[i] * sigB[i];
    nA += sigA[i] * sigA[i];
    nB += sigB[i] * sigB[i];
  }
  const histSim = dot / (Math.sqrt(nA * nB) || 1);

  let spDiffSum = 0;
  for (let i = 12; i < 48; i++) {
    spDiffSum += Math.abs(sigA[i] - sigB[i]);
  }
  const spatialSim = Math.max(0, 1 - spDiffSum / (36 * 65));
  const prior = usageRank > 0 && usageRank <= 150 ? Math.max(0, 1 - usageRank / 165) : 0;

  return 0.50 * histSim + 0.38 * spatialSim + 0.12 * prior;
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

export function matchSixSlotsVisually({ canvas, region, sigs, dexPokemon, rankMap }) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const boxes = computeSlotBoxes(canvas.width, canvas.height, region);
  const sigEntries = Object.entries(sigs);

  const usedSpeciesNums = new Set();
  const slots = [];

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const imgData = ctx.getImageData(b.x, b.y, b.w, b.h);
    const slotSig = extractSlotSignature(imgData);

    const tc = document.createElement('canvas');
    tc.width = 76;
    tc.height = Math.max(44, Math.round((76 * b.h) / Math.max(1, b.w)));
    tc.getContext('2d').drawImage(canvas, b.x, b.y, b.w, b.h, 0, 0, tc.width, tc.height);
    const cropUrl = tc.toDataURL('image/jpeg', 0.78);

    const scored = [];
    if (slotSig) {
      for (const [pid, refSig] of sigEntries) {
        const pInfo = dexPokemon[pid];
        if (!pInfo) continue;
        const rnk = rankMap.get(pid) ?? 0;
        const sc = scoreSignatureSimilarity(slotSig, refSig, rnk);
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
          if (sim >= 0.74 && sim > bestScore) {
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
  return unique;
}
