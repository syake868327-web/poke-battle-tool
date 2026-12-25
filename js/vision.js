/**
 * Fast Client-Side Photo Compression & Gemini Vision Opponent Team Recognition
 * Stores API Key strictly in browser localStorage (never sent anywhere except Google Gemini API).
 */

const STORAGE_KEY_API = 'pbt_gemini_api_key';
const STORAGE_KEY_MODEL = 'pbt_gemini_model';

export const DEFAULT_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-helium',
  'gemini-3.8-flash',
];

export function getSavedApiKey() {
  return (localStorage.getItem(STORAGE_KEY_API) || '').trim();
}

export function setSavedApiKey(key) {
  const clean = String(key || '').trim();
  if (clean) localStorage.setItem(STORAGE_KEY_API, clean);
  else localStorage.removeItem(STORAGE_KEY_API);
}

export function getSavedModel() {
  return (localStorage.getItem(STORAGE_KEY_MODEL) || DEFAULT_GEMINI_MODELS[0]).trim();
}

export function setSavedModel(model) {
  const clean = String(model || '').trim();
  if (clean) localStorage.setItem(STORAGE_KEY_MODEL, clean);
  else localStorage.removeItem(STORAGE_KEY_MODEL);
}

function loadImageElement(fileOrBlob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(fileOrBlob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(new Error('画像の読み込みに失敗しました'));
    };
    img.src = url;
  });
}

function renderResizedJpeg(img, maxDim, quality) {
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
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Compress high-res smartphone camera shot into:
 * - visionDataUrl (~1024px JPEG, <150KB for sub-second upload)
 * - thumbDataUrl (~240px JPEG, ~12KB for localStorage battle history)
 */
export async function preparePhotoForScan(fileOrBlob) {
  const img = await loadImageElement(fileOrBlob);
  const visionDataUrl = renderResizedJpeg(img, 1080, 0.83);
  const thumbDataUrl = renderResizedJpeg(img, 260, 0.72);
  const base64Data = visionDataUrl.split(',')[1];
  return {
    visionDataUrl,
    thumbDataUrl,
    base64Data,
    mimeType: 'image/jpeg',
  };
}

function normalizeLookupStr(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/[\s・\-_()（）【】]/g, '')
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

export function matchRecognizedNamesToIds(items, dexPokemon, topOrderIds = []) {
  const byExactId = dexPokemon;
  const normMap = new Map();
  const entries = Object.values(dexPokemon);

  for (const p of entries) {
    normMap.set(p.id, p.id);
    normMap.set(normalizeLookupStr(p.ja), p.id);
    normMap.set(normalizeLookupStr(p.en), p.id);
    for (const al of p.aliases || []) {
      normMap.set(normalizeLookupStr(al), p.id);
    }
  }

  // Helpful common form fallbacks when AI returns base species name for SV top forms
  const META_DEFAULT_FORM = {
    'バドレックス': 'calyrexshadow',
    'calyrex': 'calyrexshadow',
    'ウーラオス': 'urshifurapidstrike',
    'urshifu': 'urshifurapidstrike',
    'ガチグマ': 'ursalunabloodmoon',
    'ランドロス': 'landorustherian',
    'landorus': 'landorustherian',
    'オーガポン': 'ogerponhearthflame',
    'ザシアン': 'zaciancrowned',
    'zacian': 'zaciancrowned',
    'ザマゼンタ': 'zamazentacrowned',
    'zamazenta': 'zamazentacrowned',
    'テラパゴス': 'terapagos',
  };

  const rankIndex = new Map(topOrderIds.map((id, idx) => [id, idx]));
  const matched = [];

  for (const raw of items || []) {
    const candidateStr = typeof raw === 'string' ? raw : (raw?.id || raw?.name || raw?.ja || '');
    if (!candidateStr) continue;

    const cleanId = candidateStr.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (byExactId[cleanId]) {
      if (!matched.includes(cleanId)) matched.push(cleanId);
      continue;
    }

    if (META_DEFAULT_FORM[candidateStr.trim()]) {
      const fid = META_DEFAULT_FORM[candidateStr.trim()];
      if (!matched.includes(fid)) matched.push(fid);
      continue;
    }

    const norm = normalizeLookupStr(candidateStr);
    if (normMap.has(norm)) {
      const pid = normMap.get(norm);
      if (!matched.includes(pid)) matched.push(pid);
      continue;
    }

    // Partial match prioritizing higher-usage Pokémon
    const partials = entries
      .filter((p) => {
        const nJa = normalizeLookupStr(p.ja);
        const nEn = normalizeLookupStr(p.en);
        return (norm.length >= 2 && (nJa.includes(norm) || norm.includes(nJa))) || (cleanId.length >= 3 && nEn.includes(cleanId));
      })
      .sort((a, b) => (rankIndex.get(a.id) ?? 9999) - (rankIndex.get(b.id) ?? 9999));

    if (partials.length > 0 && !matched.includes(partials[0].id)) {
      matched.push(partials[0].id);
    }
  }

  return matched.slice(0, 6);
}

async function callGeminiOnce(apiKey, model, base64Data, mimeType, promptText) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = {
    contents: [
      {
        parts: [
          { text: promptText },
          {
            inline_data: {
              mime_type: mimeType,
              data: base64Data,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
    },
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    let detail = '';
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || '';
    } catch {}
    const err = new Error(detail || `Gemini API HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  return text;
}

export async function recognizeTeamFromPhoto({ apiKey, preferredModel, base64Data, mimeType, dexPokemon, topOrderIds }) {
  if (!apiKey) {
    throw new Error('Gemini APIキーが設定されていません');
  }

  // Provide top 90 SV BSS IDs + form identification hints so recognition is near-100% accurate
  const topHints = topOrderIds
    .slice(0, 90)
    .map((id) => `${id}(${dexPokemon[id]?.ja || id})`)
    .join(', ');

  const promptText = [
    'あなたはポケモンSV（スカーレット・バイオレット）ランクバトルの選出画面（見せ合い画面・パーティ画面）の画像認識アシスタントです。',
    '画像に写っている「対戦相手のパーティ（最大6体のポケモン）」を上から順番（または左上から順番）に特定してください。',
    'もし自分のパーティ（左側）と相手のパーティ（右側）の両方が写っている選出画面の場合は、必ず「右側にある相手の6体」を抽出してください。1つのパーティ（6体以下）だけが写っている場合はそのパーティを抽出してください。',
    'フォルム違いに注意してください：',
    '- バドレックス: 黒/紫の馬=calyrexshadow、白/氷の馬=calyrexice',
    '- オーガポン: 赤い仮面=ogerponhearthflame、青い仮面=ogerponwellspring、灰色の岩仮面=ogerponcornerstone、緑/仮面なし=ogerpon',
    '- ガチグマ: 額に赤い満月があり二足気味=ursalunabloodmoon、茶色の四足=ursaluna',
    '- ウーラオス: 青っぽい水流の構え・標準=urshifurapidstrike、一撃の構え=urshifu',
    '- ランドロス: 四足の霊獣=landorustherian、雲に乗った化身=landorus',
    '- ザシアン(剣)=zaciancrowned、ザマゼンタ(盾)=zamazentacrowned、日食ネクロズマ=necrozmaduskmane、月食ネクロズマ=necrozmadawnwings',
    `主要な英語IDと日本語名の対応例: ${topHints}`,
    '必ず次のJSON形式のみを出力してください: {"pokemon": ["idまたは日本語名", ...]}',
  ].join('\n');

  const modelsToTry = [
    preferredModel,
    ...DEFAULT_GEMINI_MODELS.filter((m) => m !== preferredModel),
  ].filter(Boolean);

  let lastErr = null;
  for (const model of modelsToTry) {
    try {
      const rawText = await callGeminiOnce(apiKey, model, base64Data, mimeType, promptText);
      const cleaned = rawText.replace(/```json|```/gi, '').trim();
      const parsed = JSON.parse(cleaned);
      const arr = Array.isArray(parsed) ? parsed : (parsed.pokemon || parsed.team || []);
      const ids = matchRecognizedNamesToIds(arr, dexPokemon, topOrderIds);
      return { ids, rawList: arr, usedModel: model };
    } catch (err) {
      lastErr = err;
      // Auth error (401/403 with invalid key) should stop immediately
      if (err.status === 400 && /API key not valid/i.test(err.message || '')) {
        throw new Error('APIキーが無効です。Google AI Studioのキーを確認してください。');
      }
      if (err.status === 401 || err.status === 403) {
        throw new Error(`API認証エラー (${err.status}): ${err.message}`);
      }
      // If 404 (model retired/unavailable) or 503, continue to next fallback model
    }
  }

  throw lastErr || new Error('画像認識に失敗しました');
}
