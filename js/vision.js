/**
 * 100% API-Key-Free Browser-Native Pokémon Team Vision & Japanese OCR Engine
 * Combines:
 * 1. 6-Slot Perceptual Sprite Signature Matching (12-bin HSV/Earth Histogram + 3x3 Spatial RGB/Silhouette + Species Clause)
 * 2. In-Browser Japanese OCR (Tesseract.js WebAssembly CDN, optional progressive enhancement when text names exist)
 */

const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';

export const LAYOUT_PRESETS = {
  'sv-preview': {
    key: 'sv-preview',
    label: 'SV選出（右6体）',
    cols: 1,
    rows: 6,
    x: 0.60,
    y: 0.14,
    w: 0.28,
    h: 0.78,
  },
  'col-6': {
    key: 'col-6',
    label: '縦1列（6体アップ）',
    cols: 1,
    rows: 6,
    x: 0.16,
    y: 0.05,
    w: 0.68,
    h: 0.90,
  },
  'grid-2x3': {
    key: 'grid-2x3',
    label: '2列×3段（レンタル等）',
    cols: 2,
    rows: 3,
    x: 0.05,
    y: 0.12,
    w: 0.90,
    h: 0.80,
  },
  'row-6': {
    key: 'row-6',
    label: '横1列（6体並び）',
    cols: 6,
    rows: 1,
    x: 0.04,
    y: 0.24,
    w: 0.92,
    h: 0.52,
  },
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

function renderResizedCanvas(img, maxDim) {
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (w > maxDim || h > maxDim) {
    const scale = maxDim / Math.max(w, h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  return canvas;
}

export function guessInitialPresetKey(width, height) {
  const ratio = width / Math.max(1, height);
  if (ratio < 0.88) return 'col-6';     // Portrait close-up of 6 vertical icons
  if (ratio > 2.35) return 'row-6';     // Wide horizontal banner of 6 icons
  return 'sv-preview';                  // Standard 16:9 / 4:3 Switch screen photo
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
    initialPreset: guessInitialPresetKey(workCanvas.width, workCanvas.height),
  };
}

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

/**
 * Extract foreground Pokémon signature from a cropped slot ImageData by estimating
 * background color around the slot perimeter and isolating high-contrast interior pixels.
 */
function extractSlotSignature(imageData) {
  const { width: w, height: h, data } = imageData;
  if (w < 8 || h < 8) return null;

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
      if (grad < 20) {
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

  // Fallback if uniform crop: take central 60% ellipse
  if (fgLums.length < 16) {
    for (let y = Math.floor(h * 0.2); y < Math.ceil(h * 0.8); y++) {
      for (let x = Math.floor(w * 0.2); x < Math.ceil(w * 0.8); x++) {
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

  const x0 = xs[Math.floor(xs.length * 0.03)] ?? 0;
  const x1 = Math.max(x0 + 1, xs[Math.floor(xs.length * 0.97)] ?? w - 1);
  const y0 = ys[Math.floor(ys.length * 0.03)] ?? 0;
  const y1 = Math.max(y0 + 1, ys[Math.floor(ys.length * 0.97)] ?? h - 1);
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

function scoreSignatureSimilarity(sigA, sigB, usageRank = 300) {
  // 1. 12-bin Histogram Cosine Similarity (0..1)
  let dot = 0;
  let nA = 0;
  let nB = 0;
  for (let i = 0; i < 12; i++) {
    dot += sigA[i] * sigB[i];
    nA += sigA[i] * sigA[i];
    nB += sigB[i] * sigB[i];
  }
  const histSim = dot / (Math.sqrt(nA * nB) || 1);

  // 2. 3x3 Spatial RGB + Fill Similarity (0..1)
  let spDiffSum = 0;
  for (let i = 12; i < 48; i++) {
    spDiffSum += Math.abs(sigA[i] - sigB[i]);
  }
  const spatialSim = Math.max(0, 1 - spDiffSum / (36 * 65));

  // 3. Gentle SV Meta Usage Prior (helps common ranked Pokémon beat obscure lookalikes without blocking rare picks)
  const prior = Math.max(0, 1 - Math.min(260, usageRank) / 280);

  return 0.52 * histSim + 0.40 * spatialSim + 0.08 * prior;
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
 * Instant (<35ms) 6-Slot Visual Matching on Canvas with Species Clause deduplication
 */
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

    // Render small thumbnail dataURL for the slot crop UI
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
        const rnk = rankMap.get(pid) ?? 320;
        const sc = scoreSignatureSimilarity(slotSig, refSig, rnk);
        scored.push({ id: pid, num: pInfo.num, score: sc });
      }
      scored.sort((a, b) => b.score - a.score);
    }

    // Pick top 1 obeying Species Clause (distinct National Dex num), plus top 5 distinct-species candidates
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

    if (!bestId) {
      bestId = candidates[0] || 'pikachu';
    }
    // Ensure bestId is first in candidates
    const orderedCands = [bestId, ...candidates.filter((c) => c !== bestId)].slice(0, 5);

    slots.push({
      slotIndex: i,
      box: b,
      cropUrl,
      pickedId: bestId,
      candidates: orderedCands,
      method: 'visual',
    });
  }

  return slots;
}

/* ==========================================================================
   Progressive Enhancement: In-Browser Japanese OCR (Tesseract.js CDN, No API Key)
   Reads printed Japanese Pokémon names when present (Rental Cards / Team Screens)
   ========================================================================== */

function normalizeOcrKana(str) {
  return String(str || '')
    .normalize('NFKC')
    .replace(/[\u3041-\u3096]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60)) // Hiragana -> Katakana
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

  // Build high-contrast grayscale canvas for crisp Japanese text extraction
  const ocrCanvas = document.createElement('canvas');
  ocrCanvas.width = canvas.width;
  ocrCanvas.height = canvas.height;
  const octx = ocrCanvas.getContext('2d');
  octx.filter = 'grayscale(100%) contrast(155%)';
  octx.drawImage(canvas, 0, 0);

  const { data } = await worker.recognize(ocrCanvas);
  const lines = data?.lines || [];
  if (!lines.length) return [];

  // Build normalized lookup list (preferring higher-usage forms when baseJa matches, e.g., バドレックス -> 黒馬, ウーラオス -> 連撃)
  const candidatesPool = Object.values(dexPokemon)
    .map((p) => ({
      id: p.id,
      num: p.num,
      kata: normalizeOcrKana(p.baseJa || p.ja.replace(/\(.*\)/, '')),
      fullKata: normalizeOcrKana(p.ja),
      rank: rankMap.get(p.id) ?? 9999,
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
      // Sliding window fuzzy bigram similarity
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
      hits.push({
        id: bestMatch.id,
        num: bestMatch.num,
        score: bestScore,
        cx,
        cy,
      });
    }
  }

  // If >6 Pokémon names detected across full 16:9 screen (e.g. Left=My 6, Right=Opponent 6), prefer right half!
  let filtered = hits;
  const rightHalfHits = hits.filter((h) => h.cx >= canvas.width * 0.45);
  if (hits.length > 6 && rightHalfHits.length >= 3) {
    filtered = rightHalfHits;
  }

  // Sort top-to-bottom, left-to-right and deduplicate by National Dex num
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
