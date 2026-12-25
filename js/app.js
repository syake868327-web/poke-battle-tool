/**
 * ポケ戦ナビ SV — Fast Opponent Team Recorder, Usage Ranking Viewer & Gen 9 Damage Cockpit
 */

import {
  TYPE_JA,
  ALL_TYPES,
  NATURES,
  STAT_KEYS,
  parseSpread,
  formatSpreadJa,
  computeStatsLv50,
  computeEffectiveSpeed,
  calculateDamage,
} from './calc.js';

import {
  DEFAULT_GEMINI_MODELS,
  getSavedApiKey,
  setSavedApiKey,
  getSavedModel,
  setSavedModel,
  preparePhotoForScan,
  recognizeTeamFromPhoto,
} from './vision.js';

const STORAGE_MY_TEAM = 'pbt_my_team_v1';
const STORAGE_OPP_TEAM = 'pbt_opp_team_v1';
const STORAGE_HISTORY = 'pbt_battle_history_v1';
const STORAGE_THEME = 'pbt_theme_v1';

const SPRITE_BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';

// Competitive items quick list (always available in dropdowns in addition to the Pokémon's top statistical items)
const COMMON_COMP_ITEMS = [
  'none',
  'choicespecs',
  'choiceband',
  'choicescarf',
  'lifeorb',
  'focussash',
  'boosterenergy',
  'assaultvest',
  'leftovers',
  'sitrusberry',
  'rockyhelmet',
  'heavydutyboots',
  'loadeddice',
  'expertbelt',
  'punchingglove',
  'silkscarf',
  'blackglasses',
  'charcoal',
  'mysticwater',
  'magnet',
  'nevermeltice',
  'spelltag',
  'fairyfeather',
  'softsand',
  'eviolite',
  'airballoon',
  'covertcloak',
  'clearamulet',
  'weaknesspolicy',
  'rustedsword',
  'rustedshield',
  'hearthflamemask',
  'wellspringmask',
  'cornerstonemask',
];

const BOOST_MOVE_EFFECTS = {
  swordsdance: { label: '攻撃 +2', changes: [[1, 2]] },
  nastyplot:   { label: '特攻 +2', changes: [[3, 2]] },
  dragondance: { label: '攻撃+1 / 素早さ+1', changes: [[1, 1], [5, 1]] },
  calmmind:    { label: '特攻+1 / 特防+1', changes: [[3, 1], [4, 1]] },
  bulkup:      { label: '攻撃+1 / 防御+1', changes: [[1, 1], [2, 1]] },
  irondefense: { label: '防御 +2', changes: [[2, 2]] },
  agility:     { label: '素早さ +2', changes: [[5, 2]] },
  trailblaze:  { label: '素早さ +1', changes: [[5, 1]] },
  flamecharge: { label: '素早さ +1', changes: [[5, 1]] },
};

const state = {
  dex: null,
  regKey: 'regi',
  statsByReg: {},
  statMap: new Map(), // pokeId -> stat entry in active regulation
  topOrderIds: [],

  // Opponent 6-slot team (array of 6 fighter objects or null)
  oppTeam: [null, null, null, null, null, null],
  oppIdx: 0,

  // My 6-slot saved team
  myTeam: [],
  myIdx: 0,

  // Direction: 'def' (Opponent -> Me) | 'atk' (Me -> Opponent)
  direction: 'def',
  activeOppMove: '',
  activeMyMove: '',

  // Field / Environment
  env: {
    weather: '',   // '' (auto by ability), 'sun', 'rain', 'sand', 'snow', 'none'
    terrain: '',   // '' (auto by ability), 'electric', 'grassy', 'psychic', 'misty', 'none'
    screen: false,
    isCrit: false,
    hazardPct: 0,  // 0, 0.125, 0.25
  },

  // Captured photo reference
  currentPhoto: null, // { visionDataUrl, thumbDataUrl, statusText }
  history: [],

  // UI Modal contexts
  pickerContext: null, // { target: 'opp' | 'my-edit', slotIndex: number }
  editingMySlot: 0,
  mobTab: 'stats',
};

function spriteUrl(pokeEntry) {
  if (!pokeEntry) return '';
  return `${SPRITE_BASE}${pokeEntry.sprite || pokeEntry.num}.png`;
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function itemJa(itemId) {
  if (!itemId || itemId === 'none') return 'なし';
  return state.dex?.items?.[itemId] || itemId;
}

function abilityJa(abilId) {
  if (!abilId || abilId === 'none') return 'なし';
  return state.dex?.abilities?.[abilId] || abilId;
}

function showToast(msg) {
  const el = document.getElementById('toast-msg');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    el.hidden = true;
  }, 2300);
}

/**
 * Create a default Fighter state from Smogon BSS #1 statistical build
 */
function createFighterFromStats(pokeId) {
  const pDex = state.dex.pokemon[pokeId];
  if (!pDex) return null;
  const st = state.statMap.get(pokeId);

  let nature = 'Hardy';
  let evs = [0, 0, 0, 0, 0, 0];
  if (st?.spreads?.length) {
    const parsed = parseSpread(st.spreads[0][0]);
    nature = parsed.nature;
    evs = parsed.evs;
  } else {
    // Intelligent fallback spread based on base stats
    const isPhys = pDex.bs[1] >= pDex.bs[3];
    if (pDex.bs[5] >= 95) {
      nature = isPhys ? 'Jolly' : 'Timid';
      evs = isPhys ? [4, 252, 0, 0, 0, 252] : [4, 0, 0, 252, 0, 252];
    } else {
      nature = isPhys ? 'Adamant' : 'Modest';
      evs = isPhys ? [252, 252, 4, 0, 0, 0] : [252, 0, 4, 252, 0, 0];
    }
  }

  let item = st?.items?.[0]?.[0] || 'none';
  if (pokeId === 'zaciancrowned') item = 'rustedsword';
  if (pokeId === 'zamazentacrowned') item = 'rustedshield';
  if (pokeId === 'ogerponhearthflame') item = 'hearthflamemask';
  if (pokeId === 'ogerponwellspring') item = 'wellspringmask';
  if (pokeId === 'ogerponcornerstone') item = 'cornerstonemask';

  const ability = st?.abilities?.[0]?.[0] || pDex.abilities?.[0] || 'none';

  // Pick top 4 moves (prioritizing at least 1 damaging move first)
  const rawMoves = (st?.moves || []).map(([m]) => m).filter((m) => state.dex.moves[m]);
  const atkMoves = rawMoves.filter((m) => state.dex.moves[m]?.cat !== 'Z');
  const moves = rawMoves.slice(0, 4);
  if (moves.length === 0) {
    // Fallback basic STAB moves if unranked species
    const fallbackByType = {
      normal: 'bodyslam', fire: 'flamethrower', water: 'surf', electric: 'thunderbolt',
      grass: 'energyball', ice: 'icebeam', fighting: 'closecombat', poison: 'sludgebomb',
      ground: 'earthquake', flying: 'airslash', psychic: 'psychic', bug: 'bugbuzz',
      rock: 'stoneedge', ghost: 'shadowball', dragon: 'dracometeor', dark: 'crunch',
      steel: 'ironhead', fairy: 'moonblast',
    };
    for (const t of pDex.types) {
      if (fallbackByType[t]) moves.push(fallbackByType[t]);
    }
    if (!moves.length) moves.push('terablast');
  }

  const defaultRanks = [0, 0, 0, 0, 0, 0];
  if (ability === 'intrepidsword') defaultRanks[1] = 1;
  if (ability === 'dauntlessshield') defaultRanks[2] = 1;

  return {
    id: pokeId,
    nature,
    evs,
    ivs: [31, 31, 31, 31, 31, 31],
    item,
    ability,
    tera: 'none',
    ranks: defaultRanks,
    burned: false,
    paralyzed: false,
    tailwind: false,
    presetKey: 'stat1',
    moves,
    defaultAtkMove: atkMoves[0] || moves[0] || 'terablast',
  };
}

function applyQuickPreset(fighter, presetKey) {
  const pDex = state.dex.pokemon[fighter.id];
  if (!pDex) return;
  const st = state.statMap.get(fighter.id);
  const isPhys = pDex.bs[1] >= pDex.bs[3];

  fighter.presetKey = presetKey;
  if (presetKey === 'stat1') {
    if (st?.spreads?.[0]) {
      const sp = parseSpread(st.spreads[0][0]);
      fighter.nature = sp.nature;
      fighter.evs = sp.evs;
    }
    if (st?.items?.[0]) fighter.item = st.items[0][0];
    if (st?.abilities?.[0]) fighter.ability = st.abilities[0][0];
  } else if (presetKey === 'maxOff') {
    fighter.nature = isPhys ? 'Adamant' : 'Modest';
    fighter.evs = isPhys ? [4, 252, 0, 0, 0, 252] : [4, 0, 0, 252, 0, 252];
  } else if (presetKey === 'maxSpe') {
    fighter.nature = isPhys ? 'Jolly' : 'Timid';
    fighter.evs = isPhys ? [4, 252, 0, 0, 0, 252] : [4, 0, 0, 252, 0, 252];
  } else if (presetKey === 'zero') {
    fighter.nature = 'Hardy';
    fighter.evs = [0, 0, 0, 0, 0, 0];
  } else if (presetKey === 'h252') {
    fighter.nature = isPhys ? 'Adamant' : 'Modest';
    fighter.evs = isPhys ? [252, 252, 4, 0, 0, 0] : [252, 0, 4, 252, 0, 0];
  } else if (presetKey === 'hb') {
    fighter.nature = isPhys ? 'Impish' : 'Bold';
    fighter.evs = [252, 0, 252, 0, 4, 0];
  } else if (presetKey === 'hd') {
    fighter.nature = isPhys ? 'Careful' : 'Calm';
    fighter.evs = [252, 0, 4, 0, 252, 0];
  }
}

function loadPersistedTeams() {
  // History
  try {
    const rawH = JSON.parse(localStorage.getItem(STORAGE_HISTORY) || '[]');
    if (Array.isArray(rawH)) state.history = rawH;
  } catch {}

  // My Team (6 Pokémon)
  let loadedMy = null;
  try {
    const rawMy = JSON.parse(localStorage.getItem(STORAGE_MY_TEAM) || 'null');
    if (Array.isArray(rawMy) && rawMy.length === 6 && rawMy.every((x) => x && state.dex.pokemon[x.id])) {
      loadedMy = rawMy;
    }
  } catch {}

  if (loadedMy) {
    state.myTeam = loadedMy;
  } else {
    const sampleMyIds = ['miraidon', 'landorustherian', 'urshifurapidstrike', 'chienpao', 'ursalunabloodmoon', 'fluttermane'];
    state.myTeam = sampleMyIds.map((id) => createFighterFromStats(id));
  }

  // Opponent Team (6 slots)
  let loadedOpp = null;
  try {
    const rawOpp = JSON.parse(localStorage.getItem(STORAGE_OPP_TEAM) || 'null');
    if (Array.isArray(rawOpp) && rawOpp.length === 6) {
      loadedOpp = rawOpp.map((x) => (x && state.dex.pokemon[x.id] ? x : null));
    }
  } catch {}

  if (loadedOpp && loadedOpp.some(Boolean)) {
    state.oppTeam = loadedOpp;
  } else {
    const sampleOppIds = ['calyrexshadow', 'tinglu', 'koraidon', 'chienpao', 'fluttermane', 'dondozo'];
    state.oppTeam = sampleOppIds.map((id) => createFighterFromStats(id));
  }

  const firstIdx = state.oppTeam.findIndex(Boolean);
  state.oppIdx = firstIdx >= 0 ? firstIdx : 0;
  syncDefaultMoves();
}

function saveMyTeam() {
  try {
    localStorage.setItem(STORAGE_MY_TEAM, JSON.stringify(state.myTeam));
  } catch {}
}

function saveOppTeam() {
  try {
    localStorage.setItem(STORAGE_OPP_TEAM, JSON.stringify(state.oppTeam));
  } catch {}
}

function saveHistory() {
  try {
    localStorage.setItem(STORAGE_HISTORY, JSON.stringify(state.history.slice(0, 20)));
  } catch {
    // If quota exceeded due to thumbnails, trim oldest thumbnails
    for (let i = state.history.length - 1; i >= 5; i--) {
      if (state.history[i]) state.history[i].thumb = null;
    }
    try {
      localStorage.setItem(STORAGE_HISTORY, JSON.stringify(state.history.slice(0, 15)));
    } catch {}
  }
}

function recordCurrentOpponentToHistory(sourceLabel = '手動記録', thumbDataUrl = null) {
  const validIds = state.oppTeam.filter(Boolean).map((f) => f.id);
  if (!validIds.length) {
    showToast('記録する相手ポケモンが選択されていません');
    return;
  }
  // Avoid duplicate back-to-back identical saves within 10 seconds
  const topRecent = state.history[0];
  if (
    topRecent &&
    JSON.stringify(topRecent.ids) === JSON.stringify(validIds) &&
    Date.now() - topRecent.ts < 8000
  ) {
    if (thumbDataUrl && !topRecent.thumb) {
      topRecent.thumb = thumbDataUrl;
      saveHistory();
    }
    return;
  }

  state.history.unshift({
    id: `h_${Date.now()}`,
    ts: Date.now(),
    source: sourceLabel,
    regKey: state.regKey,
    ids: validIds,
    thumb: thumbDataUrl || state.currentPhoto?.thumbDataUrl || null,
    memo: '',
  });
  state.history = state.history.slice(0, 20);
  saveHistory();
}

function syncDefaultMoves() {
  const opp = getActiveOpp();
  if (opp) {
    const st = state.statMap.get(opp.id);
    const rankedMoves = (st?.moves || []).map(([m]) => m);
    const firstDamaging = rankedMoves.find((m) => state.dex.moves[m]?.cat !== 'Z');
    if (!state.activeOppMove || (!rankedMoves.includes(state.activeOppMove) && state.activeOppMove !== opp.defaultAtkMove)) {
      state.activeOppMove = firstDamaging || opp.defaultAtkMove || rankedMoves[0] || 'terablast';
    }
  }
  const my = getActiveMy();
  if (my) {
    if (!state.activeMyMove || !my.moves?.includes(state.activeMyMove)) {
      const firstAtk = (my.moves || []).find((m) => state.dex.moves[m]?.cat !== 'Z');
      state.activeMyMove = firstAtk || my.moves?.[0] || my.defaultAtkMove || 'terablast';
    }
  }
}

function getActiveOpp() {
  return state.oppTeam[state.oppIdx] || state.oppTeam.find(Boolean) || null;
}

function getActiveMy() {
  return state.myTeam[state.myIdx] || state.myTeam[0] || null;
}

async function loadRegulationStats(regKey) {
  if (!state.statsByReg[regKey]) {
    const res = await fetch(`./data/stats-${regKey}.json`);
    if (!res.ok) throw new Error(`Failed to load stats-${regKey}.json`);
    state.statsByReg[regKey] = await res.json();
  }
  state.regKey = regKey;
  const stObj = state.statsByReg[regKey];
  state.statMap = new Map();
  state.topOrderIds = [];
  for (const p of stObj.pokemon) {
    state.statMap.set(p.id, p);
    state.topOrderIds.push(p.id);
  }
}

/* ==========================================================================
   Rendering Functions (Fast, Batched DOM Updates)
   ========================================================================== */

function renderAll() {
  renderHeaderState();
  renderOppSlots();
  renderPhotoStrip();
  renderLeftStatsPane();
  renderRightCalcPane();
}

function renderHeaderState() {
  const apiBtn = document.getElementById('btn-open-api');
  if (apiBtn) {
    const hasKey = Boolean(getSavedApiKey());
    apiBtn.classList.toggle('has-key', hasKey);
    apiBtn.innerHTML = hasKey ? '🔑 AI認識ON' : '🔑 AIキー設定';
  }
  const regSel = document.getElementById('reg-select');
  if (regSel && regSel.value !== state.regKey) {
    regSel.value = state.regKey;
  }
}

function renderOppSlots() {
  const container = document.getElementById('opp-slots');
  if (!container) return;

  container.innerHTML = state.oppTeam
    .map((f, idx) => {
      const isActive = idx === state.oppIdx;
      if (!f) {
        return `
          <button type="button" class="opp-slot empty ${isActive ? 'active' : ''}" data-opp-slot="${idx}" id="opp-slot-${idx}" title="タップして相手ポケモンを選択">
            <span>＋ 枠${idx + 1}</span>
          </button>
        `;
      }
      const pDex = state.dex.pokemon[f.id];
      const teraDot =
        f.tera && f.tera !== 'none'
          ? `<span class="opp-slot-tera-dot t-${escapeHtml(f.tera)}" title="テラス: ${TYPE_JA[f.tera]}"></span>`
          : '';
      return `
        <div class="opp-slot ${isActive ? 'active' : ''}" data-opp-slot="${idx}" id="opp-slot-${idx}" role="button" tabindex="0">
          ${teraDot}
          <button type="button" class="opp-slot-clear" data-opp-change="${idx}" title="この枠のポケモンを変更">✎</button>
          <img class="opp-slot-sprite" src="${spriteUrl(pDex)}" alt="${escapeHtml(pDex.ja)}" loading="eager" />
          <span class="opp-slot-name">${escapeHtml(pDex.ja.replace(/\(.*\)/, ''))}</span>
        </div>
      `;
    })
    .join('');
}

function renderPhotoStrip() {
  const strip = document.getElementById('photo-strip');
  if (!strip) return;
  if (!state.currentPhoto) {
    strip.hidden = true;
    return;
  }
  strip.hidden = false;
  document.getElementById('photo-thumb').src = state.currentPhoto.visionDataUrl;
  document.getElementById('photo-status-text').textContent = state.currentPhoto.statusText || '撮影画像を参照中';
}

function resolveDisplayMove(mId, fighter) {
  const mv = state.dex.moves[mId];
  if (!mv) return null;
  let type = mv.type;
  let ja = mv.ja;
  let bp = mv.bp;
  let cat = mv.cat;
  if (mId === 'ivycudgel' && fighter) {
    if (fighter.id === 'ogerponhearthflame') type = 'fire';
    else if (fighter.id === 'ogerponwellspring') type = 'water';
    else if (fighter.id === 'ogerponcornerstone') type = 'rock';
  } else if (mId === 'ironhead' && fighter) {
    if (fighter.id === 'zaciancrowned' && fighter.item === 'rustedsword') {
      ja = 'きょじゅうざん';
      bp = 100;
    } else if (fighter.id === 'zamazentacrowned' && fighter.item === 'rustedshield') {
      ja = 'きょじゅうだん';
      bp = 100;
    }
  } else if (mId === 'terablast' && fighter?.tera && fighter.tera !== 'none') {
    type = fighter.tera;
    if (fighter.tera === 'stellar') bp = 100;
  }
  return { ...mv, type, ja, bp, cat };
}

function renderLeftStatsPane() {
  const container = document.getElementById('stats-pane-content');
  if (!container) return;

  const opp = getActiveOpp();
  if (!opp) {
    container.innerHTML = `
      <div style="padding:28px 12px;text-align:center;color:var(--ink-muted);">
        <p style="font-weight:800;font-size:0.95rem;margin:0 0 10px;">上の枠または「📷 写真で編成記録」から相手ポケモンを選択してください</p>
        <button type="button" class="btn-primary" id="btn-empty-pick">🔍 ポケモンを検索・選択</button>
      </div>
    `;
    document.getElementById('btn-empty-pick')?.addEventListener('click', () => openPokemonPicker('opp', state.oppIdx));
    return;
  }

  const pDex = state.dex.pokemon[opp.id];
  const st = state.statMap.get(opp.id);
  const regMeta = state.statsByReg[state.regKey];

  const typeBadges = pDex.types
    .map((t) => `<span class="type-pill t-${t}">${TYPE_JA[t]}</span>`)
    .join('');

  const teraActiveBadge =
    opp.tera && opp.tera !== 'none'
      ? `<span class="type-pill t-${opp.tera}">テラス中: ${TYPE_JA[opp.tera]}</span>`
      : '';

  const rankText = st
    ? `使用率 #${st.rank}（${st.usage}%）`
    : '統計圏外（種族値データ対応）';

  const bsHtml = STAT_KEYS.map((k, i) => `<span class="bs-item"><span>${k}</span>${pDex.bs[i]}</span>`).join('');

  // Tera Types Usage List
  const teraList = st?.tera?.length
    ? st.tera
    : pDex.types.map((t, i) => [t, i === 0 ? 60 : 30]);

  const teraHtml = teraList
    .map(([t, pct]) => {
      const isSelected = opp.tera === t;
      return `
        <button type="button" class="tera-btn t-${t} ${isSelected ? 'active' : ''}" data-set-opp-tera="${t}">
          <span class="tera-bar-bg" style="width:${Math.min(100, pct)}%"></span>
          <span class="tera-btn-left">
            <span class="tera-gem"></span>
            <span class="tera-name">${TYPE_JA[t] || t}</span>
          </span>
          <span class="tera-pct">${pct}%</span>
        </button>
      `;
    })
    .join('');

  // Moves Usage Ranking List
  const movesList = st?.moves?.length
    ? st.moves
    : opp.moves.map((m) => [m, 100]);

  const movesHtml = movesList
    .map(([mId, pct], index) => {
      const mv = resolveDisplayMove(mId, opp);
      if (!mv) return '';
      const isCurrentCalcMove = state.direction === 'def' && state.activeOppMove === mId;
      const catLabel = mv.cat === 'P' ? '物理' : mv.cat === 'S' ? '特殊' : '変化';
      const bpLabel = mv.cat === 'Z' ? (BOOST_MOVE_EFFECTS[mId]?.label || '変化') : `威力${mv.bp || '-'}`;
      return `
        <button type="button" class="move-row t-${mv.type} ${isCurrentCalcMove ? 'active' : ''}" data-tap-opp-move="${mId}">
          <span class="move-row-fill" style="width:${Math.min(100, pct)}%"></span>
          <span class="move-row-left">
            <span class="move-rank">${index + 1}</span>
            <span class="type-pill t-${mv.type}">${TYPE_JA[mv.type]}</span>
            <span class="move-name">${escapeHtml(mv.ja)}</span>
          </span>
          <span class="move-meta">
            <span class="cat-tag cat-${mv.cat}">${catLabel}</span>
            <span class="bp-tag">${escapeHtml(bpLabel)}</span>
            <span class="move-pct">${pct}%</span>
          </span>
        </button>
      `;
    })
    .join('');

  // Items / Abilities / Spreads Usage Chips
  const itemsHtml = (st?.items || [])
    .slice(0, 6)
    .map(([it, pct]) => {
      const act = opp.item === it;
      return `<button type="button" class="stat-chip ${act ? 'active' : ''}" data-set-opp-item="${it}">${escapeHtml(itemJa(it))} <span class="stat-chip-pct">${pct}%</span></button>`;
    })
    .join('');

  const abilsHtml = (st?.abilities?.length ? st.abilities : pDex.abilities.map((a) => [a, 100]))
    .map(([ab, pct]) => {
      const act = opp.ability === ab;
      return `<button type="button" class="stat-chip ${act ? 'active' : ''}" data-set-opp-abil="${ab}">${escapeHtml(abilityJa(ab))} <span class="stat-chip-pct">${pct}%</span></button>`;
    })
    .join('');

  const spreadsHtml = (st?.spreads || [])
    .slice(0, 5)
    .map(([spStr, pct]) => {
      const parsed = parseSpread(spStr);
      const isAct = opp.nature === parsed.nature && JSON.stringify(opp.evs) === JSON.stringify(parsed.evs);
      return `<button type="button" class="stat-chip ${isAct ? 'active' : ''}" data-set-opp-spread="${escapeHtml(spStr)}">${escapeHtml(formatSpreadJa(spStr))} <span class="stat-chip-pct">${pct}%</span></button>`;
    })
    .join('');

  container.innerHTML = `
    <div class="poke-hero">
      <div class="poke-hero-left">
        <div class="poke-hero-sprite-wrap">
          <img class="poke-hero-sprite" src="${spriteUrl(pDex)}" alt="${escapeHtml(pDex.ja)}" />
        </div>
        <div>
          <div class="poke-hero-title">
            <h2 class="poke-hero-name">${escapeHtml(pDex.ja)}</h2>
            <span class="rank-badge">${escapeHtml(rankText)}</span>
          </div>
          <div class="type-row">
            ${typeBadges}
            ${teraActiveBadge}
          </div>
          <div class="base-stats-strip">${bsHtml} <span class="bs-item"><span>重</span>${pDex.w}kg</span></div>
        </div>
      </div>
      <button type="button" class="hdr-btn" id="btn-swap-active-opp" title="この枠のポケモンを変更">🔄 変更</button>
    </div>

    <div class="sec-head">
      <h3 class="sec-title">💎 テラスタル使用率順</h3>
      <span class="sec-hint">
        ${opp.tera !== 'none' ? `<button type="button" class="mini-pill" id="btn-clear-opp-tera">テラス解除</button>` : 'タップで即ダメ計に反映'}
      </span>
    </div>
    <div class="tera-grid">${teraHtml}</div>

    <div class="sec-head">
      <h3 class="sec-title">⚔️ 採用技 使用率ランキング</h3>
      <span class="sec-hint">技タップで即ダメージ計算（積み技はランク反映）</span>
    </div>
    <div class="moves-list">${movesHtml}</div>

    <div class="meta-subgrid">
      <div>
        <div class="sec-head"><h3 class="sec-title">🎒 持ち物 使用率順</h3></div>
        <div class="chip-wrap">${itemsHtml || '<span class="sec-hint">データなし</span>'}</div>
      </div>
      <div>
        <div class="sec-head"><h3 class="sec-title">✨ 特性・主な配分</h3></div>
        <div class="chip-wrap" style="margin-bottom:6px;">${abilsHtml}</div>
        <div class="chip-wrap">${spreadsHtml}</div>
      </div>
    </div>

    <div style="margin-top:11px;font-size:0.71rem;color:var(--ink-muted);display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
      <span>集計元: Smogon ${escapeHtml(regMeta?.smogonFormat || '')} (${(regMeta?.totalBattles || 0).toLocaleString()}戦 / GitHub Actions毎月自動更新)</span>
    </div>
  `;

  // Wire left-pane quick tap listeners
  document.getElementById('btn-swap-active-opp')?.addEventListener('click', () => {
    openPokemonPicker('opp', state.oppIdx);
  });

  document.getElementById('btn-clear-opp-tera')?.addEventListener('click', () => {
    opp.tera = 'none';
    saveOppTeam();
    renderAll();
  });

  container.querySelectorAll('[data-set-opp-tera]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.getAttribute('data-set-opp-tera');
      opp.tera = opp.tera === t ? 'none' : t;
      saveOppTeam();
      renderAll();
    });
  });

  container.querySelectorAll('[data-tap-opp-move]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mId = btn.getAttribute('data-tap-opp-move');
      const mv = state.dex.moves[mId];
      if (mv?.cat === 'Z' && BOOST_MOVE_EFFECTS[mId]) {
        const eff = BOOST_MOVE_EFFECTS[mId];
        const firstStat = eff.changes[0][0];
        const alreadyBoosted = opp.ranks[firstStat] >= eff.changes[0][1];
        for (const [sIdx, delta] of eff.changes) {
          opp.ranks[sIdx] = alreadyBoosted ? 0 : delta;
        }
        showToast(
          alreadyBoosted
            ? `${pDex.ja}のランク上昇をリセットしました`
            : `${pDex.ja}: ${mv.ja}（${eff.label}）を反映しました`
        );
        saveOppTeam();
        renderAll();
        return;
      }
      state.direction = 'def';
      state.activeOppMove = mId;
      renderAll();
    });
  });

  container.querySelectorAll('[data-set-opp-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      opp.item = btn.getAttribute('data-set-opp-item');
      saveOppTeam();
      renderAll();
    });
  });

  container.querySelectorAll('[data-set-opp-abil]').forEach((btn) => {
    btn.addEventListener('click', () => {
      opp.ability = btn.getAttribute('data-set-opp-abil');
      saveOppTeam();
      renderAll();
    });
  });

  container.querySelectorAll('[data-set-opp-spread]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sp = parseSpread(btn.getAttribute('data-set-opp-spread'));
      opp.nature = sp.nature;
      opp.evs = sp.evs;
      opp.presetKey = 'customStat';
      saveOppTeam();
      renderAll();
    });
  });
}

function renderRightCalcPane() {
  const container = document.getElementById('calc-pane-content');
  if (!container) return;

  const opp = getActiveOpp();
  const my = getActiveMy();
  if (!opp || !my) {
    container.innerHTML = `<p style="color:var(--ink-muted);font-weight:700;">相手と自分のポケモンを選択すると即座にダメージ計算が表示されます。</p>`;
    return;
  }

  const oppDex = state.dex.pokemon[opp.id];
  const myDex = state.dex.pokemon[my.id];

  const isDefMode = state.direction === 'def';
  const attacker = isDefMode ? opp : my;
  const atkDex = isDefMode ? oppDex : myDex;
  const defender = isDefMode ? my : opp;
  const defDex = isDefMode ? myDex : oppDex;
  const moveId = isDefMode ? state.activeOppMove : state.activeMyMove;
  const moveData = state.dex.moves[moveId];

  const res = calculateDamage({
    attacker,
    atkDex,
    defender,
    defDex,
    moveId,
    moveData,
    env: state.env,
  });

  // Compute Effective Speeds
  const effEnvForSpe = {
    weather: res.effWeather || state.env.weather,
    terrain: res.effTerrain || state.env.terrain,
  };
  const mySpeInfo = computeEffectiveSpeed(my, myDex, effEnvForSpe);
  const oppSpeInfo = computeEffectiveSpeed(opp, oppDex, effEnvForSpe);

  let speCompareHtml = '';
  if (mySpeInfo.effSpe > oppSpeInfo.effSpe) {
    speCompareHtml = `<span class="spd-faster">⚡ 自分が先制（自分 S${mySpeInfo.effSpe} ＞ 相手 S${oppSpeInfo.effSpe} / +${mySpeInfo.effSpe - oppSpeInfo.effSpe}）</span>`;
  } else if (mySpeInfo.effSpe < oppSpeInfo.effSpe) {
    speCompareHtml = `<span class="spd-slower">⚠️ 相手が先制（自分 S${mySpeInfo.effSpe} ＜ 相手 S${oppSpeInfo.effSpe} / -${oppSpeInfo.effSpe - mySpeInfo.effSpe}）</span>`;
  } else {
    speCompareHtml = `<span class="spd-tie">⚖️ 同速 50%（自分 S${mySpeInfo.effSpe} ＝ 相手 S${oppSpeInfo.effSpe}）</span>`;
  }

  // Remaining HP Bar percentages
  const guaranteedRemPct = Math.max(0, Math.min(100, (res.remMinHp / Math.max(1, res.defHp)) * 100));
  const maxRemPct = Math.max(0, Math.min(100, (res.remMaxHp / Math.max(1, res.defHp)) * 100));
  const rollSpanPct = Math.max(0, maxRemPct - guaranteedRemPct);
  const hpColor =
    guaranteedRemPct > 50 ? 'var(--hp-safe)' : guaranteedRemPct > 20 ? 'var(--hp-warn)' : 'var(--hp-danger)';

  const dmgLineText =
    res.kind === 'damage' || res.kind === 'fixed'
      ? `${res.minDmg} 〜 ${res.maxDmg} ダメージ（${res.minPct}% 〜 ${res.maxPct}%）`
      : res.koText;

  // Also update Mobile Sticky HUD simultaneously!
  const mobSummary = document.getElementById('mob-dmg-summary');
  const mobKo = document.getElementById('mob-ko-pill');
  const mobHpGuar = document.getElementById('mob-hp-guar');
  const mobHpRoll = document.getElementById('mob-hp-roll');
  if (mobSummary) {
    const atkShort = atkDex.ja.replace(/\(.*\)/, '');
    const defShort = defDex.ja.replace(/\(.*\)/, '');
    mobSummary.textContent = `${res.moveName || moveData?.ja || '-'} (${atkShort}→${defShort})`;
    mobKo.textContent =
      res.kind === 'damage' || res.kind === 'fixed'
        ? `${res.minPct}〜${res.maxPct}% · ${res.koText}`
        : res.koText;
    mobHpGuar.style.width = `${guaranteedRemPct}%`;
    mobHpGuar.style.backgroundColor = hpColor;
    mobHpRoll.style.left = `${guaranteedRemPct}%`;
    mobHpRoll.style.width = `${rollSpanPct}%`;
  }

  // Simultaneous 6-Pokémon Quick Matrix on My Party Dock!
  const myDockHtml = state.myTeam
    .map((mFighter, idx) => {
      const mDex = state.dex.pokemon[mFighter.id];
      const simRes = isDefMode
        ? calculateDamage({
            attacker: opp,
            atkDex: oppDex,
            defender: mFighter,
            defDex: mDex,
            moveId: state.activeOppMove,
            moveData: state.dex.moves[state.activeOppMove],
            env: state.env,
          })
        : calculateDamage({
            attacker: mFighter,
            atkDex: mDex,
            defender: opp,
            defDex: oppDex,
            moveId: mFighter.moves?.[0] || mFighter.defaultAtkMove,
            moveData: state.dex.moves[mFighter.moves?.[0] || mFighter.defaultAtkMove],
            env: state.env,
          });

      let badgeClass = 'good';
      let shortTag = `${simRes.maxPct}%`;
      if (isDefMode) {
        // Defending: OHKO is bad (red), 2HKO is warn (amber), 3HKO+ is good (green)
        badgeClass = simRes.koTier === 'ko-1' ? 'bad' : simRes.koTier === 'ko-2' ? 'warn' : 'good';
      } else {
        // Attacking: OHKO is good (green), 2HKO is warn (amber), 3HKO+ is bad
        badgeClass = simRes.koTier === 'ko-1' ? 'good' : simRes.koTier === 'ko-2' ? 'warn' : 'bad';
      }
      if (simRes.kind === 'immune') {
        shortTag = '無効';
        badgeClass = isDefMode ? 'good' : 'bad';
      } else if (simRes.koText.startsWith('確定1発')) {
        shortTag = '確1';
      } else if (simRes.koText.startsWith('乱数1発')) {
        shortTag = '乱1';
      } else if (simRes.koText.startsWith('確定2発')) {
        shortTag = '確2';
      } else if (simRes.koText.startsWith('乱数2発')) {
        shortTag = '乱2';
      } else if (simRes.koText.startsWith('確定3発')) {
        shortTag = '確3';
      }

      return `
        <button type="button" class="my-slot ${idx === state.myIdx ? 'active' : ''}" data-my-slot="${idx}" id="my-slot-${idx}">
          <img class="my-slot-sprite" src="${spriteUrl(mDex)}" alt="${escapeHtml(mDex.ja)}" />
          <span class="my-slot-name">${escapeHtml(mDex.ja.replace(/\(.*\)/, ''))}</span>
          <span class="my-slot-ko ${badgeClass}">${escapeHtml(shortTag)}</span>
        </button>
      `;
    })
    .join('');

  // Quick 1-Tap Move Pills for current Attacker
  let quickMoveIds = [];
  if (isDefMode) {
    const oppSt = state.statMap.get(opp.id);
    quickMoveIds = (oppSt?.moves || [])
      .map(([m]) => m)
      .filter((m) => state.dex.moves[m]?.cat !== 'Z')
      .slice(0, 6);
    if (!quickMoveIds.length) quickMoveIds = opp.moves || [];
  } else {
    const mySt = state.statMap.get(my.id);
    const extra = (mySt?.moves || []).map(([m]) => m).filter((m) => state.dex.moves[m]?.cat !== 'Z');
    quickMoveIds = [...new Set([...(my.moves || []), ...extra])].slice(0, 6);
  }

  const quickMovesHtml = quickMoveIds
    .map((mId) => {
      const mv = resolveDisplayMove(mId, attacker);
      if (!mv) return '';
      const active = mId === moveId;
      return `
        <button type="button" class="qm-pill ${active ? 'active' : ''}" data-quick-calc-move="${mId}">
          <span class="type-pill t-${mv.type}" style="padding:1px 5px;font-size:0.65rem;">${TYPE_JA[mv.type]}</span>
          <span>${escapeHtml(mv.ja)}</span>
        </button>
      `;
    })
    .join('');

  // All attacking moves select dropdown (for unusual coverage moves / Tera Blast)
  const allMovePool = buildMoveDropdownOptions(atkDex.id, moveId, attacker);

  const multBadge =
    res.typeMult > 1
      ? `<span style="color:var(--accent-red);font-weight:800;">効果ばつぐん (${res.typeMult}倍)</span>`
      : res.typeMult > 0 && res.typeMult < 1
      ? `<span style="color:var(--ink-muted);font-weight:800;">いまひとつ (${res.typeMult}倍)</span>`
      : '';

  container.innerHTML = `
    <div class="dir-switch" role="tablist" aria-label="計算方向の切り替え">
      <button type="button" class="dir-btn def-mode ${isDefMode ? 'active' : ''}" id="btn-dir-def">
        🛡️ 被ダメ（相手 → 自分）
      </button>
      <button type="button" class="dir-btn atk-mode ${!isDefMode ? 'active' : ''}" id="btn-dir-atk">
        ⚔️ 与ダメ（自分 → 相手）
      </button>
    </div>

    <div class="result-box">
      <div class="matchup-line">
        <span>${escapeHtml(atkDex.ja)} の <strong>${escapeHtml(res.moveName || moveData?.ja || '')}</strong> ${res.hitLabel ? `(${res.hitLabel})` : ''} → ${escapeHtml(defDex.ja)}</span>
        ${multBadge}
      </div>
      <div class="result-headline">
        <span class="ko-verdict ${res.koTier}">${escapeHtml(res.koText)}</span>
        <span class="dmg-numbers">${escapeHtml(dmgLineText)}</span>
      </div>
      <div class="hp-gauge-track" title="残HPゲージ（濃い部分＝最大乱数後の確定残HP、薄赤帯＝乱数幅）">
        <div class="hp-gauge-guaranteed" style="width:${guaranteedRemPct}%;background:${hpColor};"></div>
        <div class="hp-gauge-roll" style="left:${guaranteedRemPct}%;width:${rollSpanPct}%;"></div>
      </div>
      <div class="hp-subrow">
        <span>残HP: ${res.remMinHp} 〜 ${res.remMaxHp} / 実数値 H${res.defHp}${state.env.hazardPct > 0 ? ` (定数削り後 ${res.startHp})` : ''}</span>
        <span>${res.effWeather && res.effWeather !== 'none' ? `天候:${weatherJa(res.effWeather)} ` : ''}${res.effTerrain && res.effTerrain !== 'none' ? `場:${terrainJa(res.effTerrain)}` : ''}</span>
      </div>
      <div class="speed-strip">
        ${speCompareHtml}
      </div>
    </div>

    <div class="my-dock-section">
      <div class="sec-head" style="margin:8px 0 5px;">
        <h3 class="sec-title">🟦 自分のパーティ（${isDefMode ? '全員の被ダメ確定数を同時表示' : 'タップで攻撃役を切替'}）</h3>
        <button type="button" class="mini-pill" id="btn-edit-my-team">✏️ マイPT登録・編集</button>
      </div>
      <div class="my-dock-grid">${myDockHtml}</div>
    </div>

    <div class="active-move-bar">
      <div class="quick-moves-pills">${quickMovesHtml}</div>
      <div class="move-select-row">
        <select class="ctrl-select" id="calc-move-select" aria-label="計算する技を選択">
          ${allMovePool}
        </select>
        <button type="button" class="env-chip ${state.env.isCrit ? 'active' : ''}" id="btn-toggle-crit">急所</button>
      </div>
    </div>

    <div class="fighters-adjust-grid">
      ${renderFighterAdjustCard('opp', opp, oppDex, isDefMode)}
      ${renderFighterAdjustCard('my', my, myDex, !isDefMode)}
    </div>

    <div class="env-strip" aria-label="天候・フィールド・壁のワンタップ切替">
      <button type="button" class="env-chip ${state.env.weather === 'sun' ? 'active' : ''}" data-env-weather="sun">☀️ 晴れ</button>
      <button type="button" class="env-chip ${state.env.weather === 'rain' ? 'active' : ''}" data-env-weather="rain">🌧️ 雨</button>
      <button type="button" class="env-chip ${state.env.weather === 'sand' ? 'active' : ''}" data-env-weather="sand">🏜️ 砂嵐</button>
      <button type="button" class="env-chip ${state.env.weather === 'snow' ? 'active' : ''}" data-env-weather="snow">❄️ 雪</button>
      <button type="button" class="env-chip ${state.env.terrain === 'electric' ? 'active' : ''}" data-env-terrain="electric">⚡ エレキF</button>
      <button type="button" class="env-chip ${state.env.terrain === 'grassy' ? 'active' : ''}" data-env-terrain="grassy">🌿 グラスF</button>
      <button type="button" class="env-chip ${state.env.terrain === 'psychic' ? 'active' : ''}" data-env-terrain="psychic">🔮 サイコF</button>
      <button type="button" class="env-chip ${state.env.terrain === 'misty' ? 'active' : ''}" data-env-terrain="misty">🌫️ ミストF</button>
      <button type="button" class="env-chip ${state.env.screen ? 'active' : ''}" id="btn-toggle-screen">🧱 壁あり</button>
      <button type="button" class="env-chip ${state.env.hazardPct === 0.125 ? 'active' : ''}" data-env-hazard="0.125">ステロ1/8</button>
      <button type="button" class="env-chip ${state.env.hazardPct === 0.25 ? 'active' : ''}" data-env-hazard="0.25">ステロ1/4</button>
    </div>

    <details class="ev-details">
      <summary>⚙️ 詳細実数値・努力値(0〜252)の微調整を開く</summary>
      <div class="fighters-adjust-grid" style="margin-top:8px;">
        ${renderEvFineTuneBlock('opp', opp, oppDex)}
        ${renderEvFineTuneBlock('my', my, myDex)}
      </div>
    </details>
  `;

  wireRightPaneEvents(container, opp, my, isDefMode);
}

function weatherJa(w) {
  return { sun: '晴れ', rain: '雨', sand: '砂嵐', snow: '雪' }[w] || '';
}

function terrainJa(t) {
  return { electric: 'エレキ', grassy: 'グラス', psychic: 'サイコ', misty: 'ミスト' }[t] || '';
}

function buildMoveDropdownOptions(pokeId, currentMoveId, fighter = null) {
  const st = state.statMap.get(pokeId);
  const topSet = new Set((st?.moves || []).map(([m]) => m));
  topSet.add('terablast');
  if (currentMoveId) topSet.add(currentMoveId);

  const topOpts = [...topSet]
    .filter((m) => state.dex.moves[m])
    .map((m) => {
      const mv = resolveDisplayMove(m, fighter || { id: pokeId });
      return `<option value="${m}" ${m === currentMoveId ? 'selected' : ''}>★ ${escapeHtml(mv.ja)} (${TYPE_JA[mv.type]} / 威力${mv.bp || '-'})</option>`;
    })
    .join('');

  const otherOpts = Object.entries(state.dex.moves)
    .filter(([id, mv]) => !topSet.has(id) && mv.cat !== 'Z' && mv.bp >= 40)
    .sort((a, b) => a[1].ja.localeCompare(b[1].ja, 'ja'))
    .map(([id, mv]) => `<option value="${id}" ${id === currentMoveId ? 'selected' : ''}>${escapeHtml(mv.ja)} (${TYPE_JA[mv.type]} / ${mv.bp})</option>`)
    .join('');

  return `<optgroup label="主な採用技・テラバースト">${topOpts}</optgroup><optgroup label="その他の全攻撃技">${otherOpts}</optgroup>`;
}

function renderFighterAdjustCard(side, fighter, pDex, isAttacker) {
  const st = state.statMap.get(fighter.id);
  const stats = computeStatsLv50(pDex.bs, fighter.evs, fighter.ivs, fighter.nature, pDex.id);

  const presets = [
    ['stat1', '統計1位'],
    ['maxOff', '特化'],
    ['maxSpe', '最速'],
    ['zero', '無振り'],
    ['h252', 'H252'],
    ['hb', 'HB特化'],
    ['hd', 'HD特化'],
  ];

  const presetBtns = presets
    .map(
      ([key, label]) =>
        `<button type="button" class="mini-pill ${fighter.presetKey === key ? 'active' : ''}" data-preset-${side}="${key}">${label}</button>`
    )
    .join('');

  // Tera select options
  const teraOpts = [
    `<option value="none" ${fighter.tera === 'none' ? 'selected' : ''}>テラスなし</option>`,
    ...ALL_TYPES.map((t) => `<option value="${t}" ${fighter.tera === t ? 'selected' : ''}>テラス: ${TYPE_JA[t]}</option>`),
  ].join('');

  // Item select options (Pokémon's statistical items + common competitive items)
  const itemPool = new Set(['none', fighter.item, ...(st?.items || []).map(([i]) => i), ...COMMON_COMP_ITEMS]);
  const itemOpts = [...itemPool]
    .filter(Boolean)
    .map((it) => `<option value="${it}" ${fighter.item === it ? 'selected' : ''}>${escapeHtml(itemJa(it))}</option>`)
    .join('');

  // Ability select options
  const abilPool = new Set([fighter.ability, ...(pDex.abilities || []), ...((st?.abilities || []).map(([a]) => a))]);
  const abilOpts = [...abilPool]
    .filter(Boolean)
    .map((ab) => `<option value="${ab}" ${fighter.ability === ab ? 'selected' : ''}>${escapeHtml(abilityJa(ab))}</option>`)
    .join('');

  // Determine relevant rank stage index: if attacker -> Atk(1) or SpA(3); if defender -> Def(2) or SpD(4)
  const activeMoveId = state.direction === 'def' ? state.activeOppMove : state.activeMyMove;
  const activeMove = state.dex.moves[activeMoveId];
  const isPhysMove = activeMove?.cat === 'P';
  const relStatIdx = isAttacker ? (isPhysMove ? 1 : 3) : (isPhysMove ? 2 : 4);
  const relLabel = STAT_KEYS[relStatIdx];
  const curRank = fighter.ranks?.[relStatIdx] || 0;

  const rankSteps = [-2, -1, 0, 1, 2].map((rk) => {
    const lbl = rk > 0 ? `+${rk}` : `${rk}`;
    return `<button type="button" class="rk-btn ${curRank === rk ? 'active' : ''}" data-rank-${side}="${relStatIdx}:${rk}">${lbl}</button>`;
  }).join('');

  return `
    <div class="fighter-card">
      <div class="fighter-card-head">
        <span class="fighter-role ${side}">${side === 'opp' ? '🟥 相手' : '🟦 自分'}: ${escapeHtml(pDex.ja)}</span>
        <span style="font-size:0.7rem;font-weight:700;color:var(--ink-muted);">${escapeHtml(formatSpreadJa({ nature: fighter.nature, evs: fighter.evs }))}</span>
      </div>
      <div class="preset-row">${presetBtns}</div>

      <div class="field-row">
        <span>テラス</span>
        <select class="ctrl-select" data-tera-${side}>${teraOpts}</select>
      </div>
      <div class="field-row">
        <span>持ち物</span>
        <select class="ctrl-select" data-item-${side}>${itemOpts}</select>
      </div>
      <div class="field-row">
        <span>特性</span>
        <select class="ctrl-select" data-abil-${side}>${abilOpts}</select>
      </div>
      <div class="field-row">
        <span>${relLabel}ランク</span>
        <div class="rank-stepper">${rankSteps}</div>
      </div>
      <div style="margin-top:6px;display:flex;justify-content:space-between;align-items:center;gap:4px;flex-wrap:wrap;">
        <span style="font-size:0.69rem;color:var(--ink-muted);font-weight:700;">実数値 ${stats.join('-')}</span>
        <div style="display:flex;gap:3px;">
          <button type="button" class="mini-pill ${fighter.burned ? 'active' : ''}" data-burn-${side}>火傷</button>
          <button type="button" class="mini-pill ${fighter.paralyzed ? 'active' : ''}" data-para-${side}>麻痺</button>
          <button type="button" class="mini-pill ${fighter.tailwind ? 'active' : ''}" data-tw-${side}>追風</button>
        </div>
      </div>
    </div>
  `;
}

function renderEvFineTuneBlock(side, fighter, pDex) {
  const stats = computeStatsLv50(pDex.bs, fighter.evs, fighter.ivs, fighter.nature, pDex.id);
  const natOpts = Object.entries(NATURES)
    .map(([k, v]) => {
      const hint = v.plus >= 0 ? `(${STAT_KEYS[v.plus]}↑${STAT_KEYS[v.minus]}↓)` : '(無補正)';
      return `<option value="${k}" ${fighter.nature === k ? 'selected' : ''}>${v.ja} ${hint}</option>`;
    })
    .join('');

  const totalEv = fighter.evs.reduce((a, b) => a + b, 0);

  const lines = STAT_KEYS.map(
    (sk, i) => `
      <div class="ev-line">
        <span>${sk}</span>
        <input type="range" min="0" max="252" step="4" value="${fighter.evs[i]}" data-ev-range="${side}:${i}" />
        <input type="number" class="ctrl-input" style="height:26px;padding:0 4px;text-align:right;" min="0" max="252" step="4" value="${fighter.evs[i]}" data-ev-num="${side}:${i}" />
        <span style="text-align:right;color:var(--ink-secondary);">${stats[i]}</span>
      </div>
    `
  ).join('');

  return `
    <div style="padding:6px 4px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:0.74rem;font-weight:800;">
        <span>${side === 'opp' ? '🟥 相手' : '🟦 自分'} (${escapeHtml(pDex.ja)})</span>
        <span style="color:${totalEv > 510 ? 'var(--accent-red)' : 'var(--ink-muted)'};">合計 ${totalEv}/508</span>
      </div>
      <select class="ctrl-select" style="width:100%;margin-bottom:6px;" data-nature-${side}>${natOpts}</select>
      <div class="ev-table">${lines}</div>
    </div>
  `;
}

function wireRightPaneEvents(container, opp, my, isDefMode) {
  document.getElementById('btn-dir-def')?.addEventListener('click', () => {
    state.direction = 'def';
    renderAll();
  });
  document.getElementById('btn-dir-atk')?.addEventListener('click', () => {
    state.direction = 'atk';
    syncDefaultMoves();
    renderAll();
  });

  container.querySelectorAll('[data-my-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.myIdx = Number(btn.getAttribute('data-my-slot'));
      syncDefaultMoves();
      renderAll();
    });
  });

  document.getElementById('btn-edit-my-team')?.addEventListener('click', () => {
    openMyTeamModal();
  });

  container.querySelectorAll('[data-quick-calc-move]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.getAttribute('data-quick-calc-move');
      if (isDefMode) state.activeOppMove = m;
      else state.activeMyMove = m;
      renderAll();
    });
  });

  document.getElementById('calc-move-select')?.addEventListener('change', (e) => {
    if (isDefMode) state.activeOppMove = e.target.value;
    else state.activeMyMove = e.target.value;
    renderAll();
  });

  document.getElementById('btn-toggle-crit')?.addEventListener('click', () => {
    state.env.isCrit = !state.env.isCrit;
    renderAll();
  });

  document.getElementById('btn-toggle-screen')?.addEventListener('click', () => {
    state.env.screen = !state.env.screen;
    renderAll();
  });

  container.querySelectorAll('[data-env-weather]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const w = btn.getAttribute('data-env-weather');
      state.env.weather = state.env.weather === w ? 'none' : w;
      renderAll();
    });
  });

  container.querySelectorAll('[data-env-terrain]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.getAttribute('data-env-terrain');
      state.env.terrain = state.env.terrain === t ? 'none' : t;
      renderAll();
    });
  });

  container.querySelectorAll('[data-env-hazard]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const h = Number(btn.getAttribute('data-env-hazard'));
      state.env.hazardPct = state.env.hazardPct === h ? 0 : h;
      renderAll();
    });
  });

  // Fighter adjustments for both 'opp' and 'my'
  for (const [side, fighter, saveFn] of [
    ['opp', opp, saveOppTeam],
    ['my', my, saveMyTeam],
  ]) {
    container.querySelectorAll(`[data-preset-${side}]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        applyQuickPreset(fighter, btn.getAttribute(`data-preset-${side}`));
        saveFn();
        renderAll();
      });
    });

    container.querySelector(`[data-tera-${side}]`)?.addEventListener('change', (e) => {
      fighter.tera = e.target.value;
      saveFn();
      renderAll();
    });

    container.querySelector(`[data-item-${side}]`)?.addEventListener('change', (e) => {
      fighter.item = e.target.value;
      saveFn();
      renderAll();
    });

    container.querySelector(`[data-abil-${side}]`)?.addEventListener('change', (e) => {
      fighter.ability = e.target.value;
      saveFn();
      renderAll();
    });

    container.querySelectorAll(`[data-rank-${side}]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const [sIdx, rk] = btn.getAttribute(`data-rank-${side}`).split(':').map(Number);
        fighter.ranks[sIdx] = rk;
        saveFn();
        renderAll();
      });
    });

    container.querySelector(`[data-burn-${side}]`)?.addEventListener('click', () => {
      fighter.burned = !fighter.burned;
      saveFn();
      renderAll();
    });
    container.querySelector(`[data-para-${side}]`)?.addEventListener('click', () => {
      fighter.paralyzed = !fighter.paralyzed;
      saveFn();
      renderAll();
    });
    container.querySelector(`[data-tw-${side}]`)?.addEventListener('click', () => {
      fighter.tailwind = !fighter.tailwind;
      saveFn();
      renderAll();
    });

    container.querySelector(`[data-nature-${side}]`)?.addEventListener('change', (e) => {
      fighter.nature = e.target.value;
      fighter.presetKey = 'custom';
      saveFn();
      renderAll();
    });
  }

  const onEvChange = (attrStr, val) => {
    const [side, idxStr] = attrStr.split(':');
    const idx = Number(idxStr);
    const fighter = side === 'opp' ? opp : my;
    fighter.evs[idx] = Math.max(0, Math.min(252, Math.round((Number(val) || 0) / 4) * 4));
    fighter.presetKey = 'custom';
    if (side === 'opp') saveOppTeam();
    else saveMyTeam();
    renderAll();
  };

  container.querySelectorAll('[data-ev-range]').forEach((inp) => {
    inp.addEventListener('change', () => onEvChange(inp.getAttribute('data-ev-range'), inp.value));
  });
  container.querySelectorAll('[data-ev-num]').forEach((inp) => {
    inp.addEventListener('change', () => onEvChange(inp.getAttribute('data-ev-num'), inp.value));
  });
}

/* ==========================================================================
   Fast Pokémon Search & Top-Meta 1-Tap Picker Modal
   ========================================================================== */

function normalizeSearchQuery(q) {
  return String(q || '')
    .trim()
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

function openPokemonPicker(target, slotIndex) {
  state.pickerContext = { target, slotIndex };
  const modal = document.getElementById('modal-picker');
  const title = document.getElementById('picker-title');
  const input = document.getElementById('picker-search-input');
  if (!modal || !input) return;

  title.textContent =
    target === 'opp'
      ? `相手の枠 ${slotIndex + 1} を選択（使用率順 / ひらがな・略称対応）`
      : `自分の枠 ${slotIndex + 1} のポケモンを選択`;

  modal.hidden = false;
  input.value = '';
  renderPickerResults('');
  setTimeout(() => input.focus(), 30);
}

function renderPickerResults(query) {
  const grid = document.getElementById('picker-grid');
  if (!grid) return;

  const q = normalizeSearchQuery(query);
  let listIds = [];

  if (!q) {
    // Show top 60 ranked Pokémon in current regulation
    listIds = state.topOrderIds.slice(0, 60);
  } else {
    const rankMap = new Map(state.topOrderIds.map((id, i) => [id, i]));
    listIds = Object.values(state.dex.pokemon)
      .filter((p) => {
        if (p.hira.includes(q) || p.ja.toLowerCase().includes(q) || p.en.toLowerCase().includes(q) || p.id.includes(q)) {
          return true;
        }
        return (p.aliases || []).some((al) => normalizeSearchQuery(al).includes(q));
      })
      .sort((a, b) => (rankMap.get(a.id) ?? 9999) - (rankMap.get(b.id) ?? 9999))
      .slice(0, 60)
      .map((p) => p.id);
  }

  if (!listIds.length) {
    grid.innerHTML = `<p style="grid-column:1/-1;text-align:center;color:var(--ink-muted);padding:18px;">該当するポケモンが見つかりません</p>`;
    return;
  }

  grid.innerHTML = listIds
    .map((id) => {
      const p = state.dex.pokemon[id];
      const st = state.statMap.get(id);
      const rankInfo = st ? `#${st.rank} (${st.usage}%)` : `図鑑No.${p.num}`;
      return `
        <button type="button" class="picker-item" data-pick-poke="${id}">
          <img src="${spriteUrl(p)}" alt="${escapeHtml(p.ja)}" loading="lazy" />
          <span class="picker-item-name">${escapeHtml(p.ja)}</span>
          <span class="picker-item-rank">${escapeHtml(rankInfo)}</span>
        </button>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-pick-poke]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pickedId = btn.getAttribute('data-pick-poke');
      onPokemonPicked(pickedId);
    });
  });
}

function onPokemonPicked(pokeId) {
  const ctx = state.pickerContext;
  if (!ctx) return;

  if (ctx.target === 'opp') {
    state.oppTeam[ctx.slotIndex] = createFighterFromStats(pokeId);
    state.oppIdx = ctx.slotIndex;
    state.activeOppMove = '';
    syncDefaultMoves();
    saveOppTeam();
    document.getElementById('modal-picker').hidden = true;
    renderAll();
  } else if (ctx.target === 'my-edit') {
    state.myTeam[ctx.slotIndex] = createFighterFromStats(pokeId);
    state.editingMySlot = ctx.slotIndex;
    syncDefaultMoves();
    saveMyTeam();
    document.getElementById('modal-picker').hidden = true;
    renderMyTeamEditor();
    renderAll();
  }
}

/* ==========================================================================
   Photo Capture & Gemini Vision Opponent Team Scanner
   ========================================================================== */

async function handleIncomingPhotoFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('画像ファイルを選択してください');
    return;
  }

  const scanModal = document.getElementById('modal-camera');
  const statusBox = document.getElementById('scan-status-box');
  const previewImg = document.getElementById('scan-preview-img');

  try {
    if (statusBox) statusBox.textContent = '📸 画像を高速圧縮しています...';
    const prepared = await preparePhotoForScan(file);

    if (previewImg) {
      previewImg.src = prepared.visionDataUrl;
      previewImg.hidden = false;
    }

    state.currentPhoto = {
      visionDataUrl: prepared.visionDataUrl,
      thumbDataUrl: prepared.thumbDataUrl,
      statusText: '写真を記録しました',
    };
    renderPhotoStrip();

    const apiKey = getSavedApiKey();
    if (!apiKey) {
      state.currentPhoto.statusText = '写真プレビュー中（AI自動読取を使うには右上の🔑AIキー設定、または枠タップで手動選択）';
      renderPhotoStrip();
      if (statusBox) {
        statusBox.innerHTML = `
          <div style="margin-top:8px;padding:10px;border-radius:8px;background:var(--accent-amber-soft);font-weight:700;font-size:0.82rem;">
            📷 写真を画面上部に固定しました！<br/>
            Gemini APIキー（無料枠利用可）を登録すると、写真から相手6体を1秒で自動入力できます。
            <div style="margin-top:8px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
              <button type="button" class="btn-primary" id="btn-prompt-apikey">🔑 APIキーを設定して自動読取</button>
              <button type="button" class="btn-secondary" id="btn-manual-with-photo">👆 写真を見ながら手動で選ぶ</button>
            </div>
          </div>
        `;
        document.getElementById('btn-prompt-apikey')?.addEventListener('click', () => {
          scanModal.hidden = true;
          openApiModal(prepared);
        });
        document.getElementById('btn-manual-with-photo')?.addEventListener('click', () => {
          scanModal.hidden = true;
          state.oppTeam = [null, null, null, null, null, null];
          state.oppIdx = 0;
          renderAll();
          openPokemonPicker('opp', 0);
        });
      }
      return;
    }

    if (statusBox) statusBox.textContent = '🤖 Gemini AIで相手の6体を解析中...（約1〜2秒）';
    state.currentPhoto.statusText = '🤖 AIで相手編成を解析中...';
    renderPhotoStrip();

    const { ids, usedModel } = await recognizeTeamFromPhoto({
      apiKey,
      preferredModel: getSavedModel(),
      base64Data: prepared.base64Data,
      mimeType: prepared.mimeType,
      dexPokemon: state.dex.pokemon,
      topOrderIds: state.topOrderIds,
    });

    if (!ids.length) {
      throw new Error('画像からポケモンを特定できませんでした。画面全体が写るように撮影するか手動で選択してください。');
    }

    const nextOpp = [null, null, null, null, null, null];
    ids.slice(0, 6).forEach((pid, i) => {
      nextOpp[i] = createFighterFromStats(pid);
    });
    state.oppTeam = nextOpp;
    state.oppIdx = 0;
    state.activeOppMove = '';
    syncDefaultMoves();
    saveOppTeam();

    const namesJa = ids.map((id) => state.dex.pokemon[id]?.ja || id).join(' / ');
    state.currentPhoto.statusText = `✅ AI読取完了 (${ids.length}体): ${namesJa}`;
    recordCurrentOpponentToHistory(`写真AI読取 (${usedModel})`, prepared.thumbDataUrl);

    if (statusBox) statusBox.textContent = `✅ 読取完了！ ${namesJa}`;
    showToast(`相手編成 (${ids.length}体) を記録しました！`);
    renderAll();

    setTimeout(() => {
      if (scanModal) scanModal.hidden = true;
    }, 650);
  } catch (err) {
    const msg = err?.message || '画像認識中にエラーが発生しました';
    if (statusBox) statusBox.textContent = `⚠️ ${msg}`;
    if (state.currentPhoto) {
      state.currentPhoto.statusText = `⚠️ ${msg}（枠タップで手動修正できます）`;
      renderPhotoStrip();
    }
    showToast(msg);
  }
}

/* ==========================================================================
   My Party 6-Pokémon Registration & Editor Modal
   ========================================================================== */

function openMyTeamModal() {
  state.editingMySlot = state.myIdx;
  const modal = document.getElementById('modal-myteam');
  if (!modal) return;
  modal.hidden = false;
  renderMyTeamEditor();
}

function renderMyTeamEditor() {
  const container = document.getElementById('myteam-editor-body');
  if (!container) return;

  const slotTabs = state.myTeam
    .map((f, idx) => {
      const p = state.dex.pokemon[f.id];
      return `
        <button type="button" class="my-slot ${idx === state.editingMySlot ? 'active' : ''}" data-edit-myslot="${idx}">
          <img class="my-slot-sprite" src="${spriteUrl(p)}" alt="${escapeHtml(p.ja)}" />
          <span class="my-slot-name">${escapeHtml(p.ja.replace(/\(.*\)/, ''))}</span>
        </button>
      `;
    })
    .join('');

  const cur = state.myTeam[state.editingMySlot];
  const pDex = state.dex.pokemon[cur.id];
  const st = state.statMap.get(cur.id);
  const stats = computeStatsLv50(pDex.bs, cur.evs, cur.ivs, cur.nature, pDex.id);

  // Move selectors for 4 slots
  const moveSelects = [0, 1, 2, 3]
    .map((mIdx) => {
      const curM = cur.moves?.[mIdx] || '';
      const opts = buildMoveDropdownOptions(cur.id, curM);
      return `
        <select class="ctrl-select" data-myedit-move="${mIdx}">
          <option value="">-- 技${mIdx + 1} --</option>
          ${opts}
        </select>
      `;
    })
    .join('');

  const natOpts = Object.entries(NATURES)
    .map(([k, v]) => `<option value="${k}" ${cur.nature === k ? 'selected' : ''}>${v.ja}</option>`)
    .join('');

  const itemPool = new Set(['none', cur.item, ...(st?.items || []).map(([i]) => i), ...COMMON_COMP_ITEMS]);
  const itemOpts = [...itemPool]
    .filter(Boolean)
    .map((it) => `<option value="${it}" ${cur.item === it ? 'selected' : ''}>${escapeHtml(itemJa(it))}</option>`)
    .join('');

  const abilPool = new Set([cur.ability, ...(pDex.abilities || []), ...((st?.abilities || []).map(([a]) => a))]);
  const abilOpts = [...abilPool]
    .filter(Boolean)
    .map((ab) => `<option value="${ab}" ${cur.ability === ab ? 'selected' : ''}>${escapeHtml(abilityJa(ab))}</option>`)
    .join('');

  container.innerHTML = `
    <div class="my-dock-grid" style="margin-bottom:12px;">${slotTabs}</div>
    <div style="padding:12px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border-subtle);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:8px;">
          <img src="${spriteUrl(pDex)}" alt="${escapeHtml(pDex.ja)}" style="width:44px;height:44px;" />
          <div>
            <strong style="font-size:1rem;">${escapeHtml(pDex.ja)}</strong>
            <div style="font-size:0.74rem;color:var(--ink-muted);font-weight:700;">実数値: ${stats.join('-')}</div>
          </div>
        </div>
        <button type="button" class="btn-secondary" id="btn-change-my-species" style="height:34px;">🔄 ポケモン変更</button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-bottom:10px;">
        <label style="font-size:0.75rem;font-weight:700;">性格<select class="ctrl-select" style="width:100%;margin-top:3px;" id="myedit-nature">${natOpts}</select></label>
        <label style="font-size:0.75rem;font-weight:700;">持ち物<select class="ctrl-select" style="width:100%;margin-top:3px;" id="myedit-item">${itemOpts}</select></label>
        <label style="font-size:0.75rem;font-weight:700;">特性<select class="ctrl-select" style="width:100%;margin-top:3px;" id="myedit-abil">${abilOpts}</select></label>
      </div>

      <div style="font-size:0.76rem;font-weight:800;margin-bottom:5px;">努力値（H / A / B / C / D / S）</div>
      <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:5px;margin-bottom:10px;">
        ${STAT_KEYS.map(
          (sk, i) => `
          <label style="font-size:0.71rem;font-weight:800;text-align:center;">
            ${sk}
            <input type="number" class="ctrl-input" style="width:100%;text-align:center;padding:0 2px;" min="0" max="252" step="4" value="${cur.evs[i]}" data-myedit-ev="${i}" />
          </label>
        `
        ).join('')}
      </div>

      <div style="font-size:0.76rem;font-weight:800;margin-bottom:5px;">覚えている4つの技（与ダメ計算でワンタップ選択可能）</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
        ${moveSelects}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-edit-myslot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.editingMySlot = Number(btn.getAttribute('data-edit-myslot'));
      renderMyTeamEditor();
    });
  });

  document.getElementById('btn-change-my-species')?.addEventListener('click', () => {
    openPokemonPicker('my-edit', state.editingMySlot);
  });

  document.getElementById('myedit-nature')?.addEventListener('change', (e) => {
    cur.nature = e.target.value;
    cur.presetKey = 'custom';
    saveMyTeam();
    renderMyTeamEditor();
    renderAll();
  });

  document.getElementById('myedit-item')?.addEventListener('change', (e) => {
    cur.item = e.target.value;
    saveMyTeam();
    renderAll();
  });

  document.getElementById('myedit-abil')?.addEventListener('change', (e) => {
    cur.ability = e.target.value;
    saveMyTeam();
    renderAll();
  });

  container.querySelectorAll('[data-myedit-ev]').forEach((inp) => {
    inp.addEventListener('change', () => {
      const idx = Number(inp.getAttribute('data-myedit-ev'));
      cur.evs[idx] = Math.max(0, Math.min(252, Math.round((Number(inp.value) || 0) / 4) * 4));
      cur.presetKey = 'custom';
      saveMyTeam();
      renderMyTeamEditor();
      renderAll();
    });
  });

  container.querySelectorAll('[data-myedit-move]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const mIdx = Number(sel.getAttribute('data-myedit-move'));
      if (!Array.isArray(cur.moves)) cur.moves = [];
      cur.moves[mIdx] = sel.value;
      cur.moves = cur.moves.filter(Boolean);
      syncDefaultMoves();
      saveMyTeam();
      renderAll();
    });
  });
}

/* ==========================================================================
   Battle History Modal (Recorded Opponent Teams + Photo Thumbnails)
   ========================================================================== */

function openHistoryModal() {
  const modal = document.getElementById('modal-history');
  if (!modal) return;
  modal.hidden = false;
  renderHistoryList();
}

function renderHistoryList() {
  const listEl = document.getElementById('history-list-body');
  if (!listEl) return;

  if (!state.history.length) {
    listEl.innerHTML = `<p style="text-align:center;color:var(--ink-muted);padding:20px;font-weight:700;">まだ記録された相手編成はありません。「📷 写真で編成記録」または「💾 現在の編成を記録」で保存されます。</p>`;
    return;
  }

  listEl.innerHTML = state.history
    .map((item, idx) => {
      const dateStr = new Date(item.ts).toLocaleString('ja-JP', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      const sprites = (item.ids || [])
        .map((id) => {
          const p = state.dex.pokemon[id];
          return p ? `<img src="${spriteUrl(p)}" alt="${escapeHtml(p.ja)}" title="${escapeHtml(p.ja)}" />` : '';
        })
        .join('');
      const thumbImg = item.thumb
        ? `<img src="${item.thumb}" alt="撮影サムネイル" style="width:56px;height:34px;object-fit:cover;border-radius:4px;border:1px solid var(--border-strong);" />`
        : '';

      return `
        <div class="history-card">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${thumbImg}
            <div class="history-sprites">${sprites}</div>
            <div style="font-size:0.73rem;color:var(--ink-muted);font-weight:700;">
              <div>${escapeHtml(dateStr)} ・ ${escapeHtml(item.source || '')}</div>
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="hdr-btn" data-load-history="${idx}">📂 読み込む</button>
            <button type="button" class="hdr-btn" data-del-history="${idx}">🗑️</button>
          </div>
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll('[data-load-history]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const h = state.history[Number(btn.getAttribute('data-load-history'))];
      if (!h) return;
      const nextOpp = [null, null, null, null, null, null];
      h.ids.slice(0, 6).forEach((id, i) => {
        if (state.dex.pokemon[id]) nextOpp[i] = createFighterFromStats(id);
      });
      state.oppTeam = nextOpp;
      state.oppIdx = 0;
      state.activeOppMove = '';
      if (h.thumb) {
        state.currentPhoto = {
          visionDataUrl: h.thumb,
          thumbDataUrl: h.thumb,
          statusText: '履歴から編成を読み込みました',
        };
      }
      syncDefaultMoves();
      saveOppTeam();
      document.getElementById('modal-history').hidden = true;
      renderAll();
      showToast('履歴から相手編成を復元しました');
    });
  });

  listEl.querySelectorAll('[data-del-history]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-del-history'));
      state.history.splice(idx, 1);
      saveHistory();
      renderHistoryList();
    });
  });
}

/* ==========================================================================
   Gemini API Key Settings Modal
   ========================================================================== */

let pendingPhotoForRetry = null;

function openApiModal(photoToRetry = null) {
  pendingPhotoForRetry = photoToRetry;
  const modal = document.getElementById('modal-api');
  const keyInput = document.getElementById('api-key-input');
  const modelSelect = document.getElementById('api-model-select');
  if (!modal) return;
  keyInput.value = getSavedApiKey();
  modelSelect.value = getSavedModel();
  modal.hidden = false;
}

/* ==========================================================================
   Initialization & Global Event Wiring
   ========================================================================== */

async function init() {
  // Apply saved theme
  const savedTheme = localStorage.getItem(STORAGE_THEME);
  if (savedTheme === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  }

  try {
    const [dexRes, regiRes] = await Promise.all([
      fetch('./data/dex.json'),
      fetch('./data/stats-regi.json'),
    ]);
    state.dex = await dexRes.json();
    state.statsByReg.regi = await regiRes.json();
    await loadRegulationStats('regi');

    // Populate Regulation Selector
    const regSel = document.getElementById('reg-select');
    if (regSel && state.dex.regulations?.length) {
      regSel.innerHTML = state.dex.regulations
        .map((r) => `<option value="${r.key}">${escapeHtml(r.label)}</option>`)
        .join('');
      regSel.addEventListener('change', async (e) => {
        await loadRegulationStats(e.target.value);
        syncDefaultMoves();
        renderAll();
        showToast(`${e.target.options[e.target.selectedIndex].text} に切り替えました`);
      });
    }

    loadPersistedTeams();
    wireGlobalControls();
    renderAll();
  } catch (err) {
    console.error(err);
    document.getElementById('stats-pane-content').innerHTML =
      `<p style="color:var(--accent-red);font-weight:800;">データの読み込みに失敗しました: ${escapeHtml(err.message)}</p>`;
  }
}

function wireGlobalControls() {
  // Opponent 6-slot clicks
  document.getElementById('opp-slots')?.addEventListener('click', (e) => {
    const changeBtn = e.target.closest('[data-opp-change]');
    if (changeBtn) {
      e.stopPropagation();
      const idx = Number(changeBtn.getAttribute('data-opp-change'));
      openPokemonPicker('opp', idx);
      return;
    }
    const slotEl = e.target.closest('[data-opp-slot]');
    if (!slotEl) return;
    const idx = Number(slotEl.getAttribute('data-opp-slot'));
    if (!state.oppTeam[idx]) {
      openPokemonPicker('opp', idx);
    } else if (state.oppIdx === idx) {
      // Second tap on active slot opens quick swap picker
      openPokemonPicker('opp', idx);
    } else {
      state.oppIdx = idx;
      state.activeOppMove = '';
      syncDefaultMoves();
      renderAll();
    }
  });

  // Camera & Quick Search buttons
  document.getElementById('btn-open-camera')?.addEventListener('click', () => {
    document.getElementById('scan-status-box').textContent = 'Switchの選出画面・パーティ画面を撮影または選択してください（Ctrl+V貼り付けも可）';
    document.getElementById('scan-preview-img').hidden = true;
    document.getElementById('modal-camera').hidden = false;
  });

  document.getElementById('btn-quick-search')?.addEventListener('click', () => {
    const emptyIdx = state.oppTeam.findIndex((x) => !x);
    openPokemonPicker('opp', emptyIdx >= 0 ? emptyIdx : state.oppIdx);
  });

  document.getElementById('btn-save-opp-record')?.addEventListener('click', () => {
    recordCurrentOpponentToHistory('手動記録');
    showToast('現在の相手編成を履歴に保存しました');
  });

  document.getElementById('btn-clear-opp-all')?.addEventListener('click', () => {
    state.oppTeam = [null, null, null, null, null, null];
    state.oppIdx = 0;
    state.currentPhoto = null;
    saveOppTeam();
    renderAll();
    openPokemonPicker('opp', 0);
  });

  // Photo strip dismiss / zoom
  document.getElementById('btn-close-photo-strip')?.addEventListener('click', () => {
    state.currentPhoto = null;
    renderPhotoStrip();
  });
  document.getElementById('photo-thumb')?.addEventListener('click', () => {
    if (!state.currentPhoto) return;
    const previewImg = document.getElementById('scan-preview-img');
    previewImg.src = state.currentPhoto.visionDataUrl;
    previewImg.hidden = false;
    document.getElementById('modal-camera').hidden = false;
  });

  // File inputs for Camera & Gallery
  document.getElementById('input-camera-capture')?.addEventListener('change', (e) => {
    if (e.target.files?.[0]) handleIncomingPhotoFile(e.target.files[0]);
    e.target.value = '';
  });
  document.getElementById('input-file-gallery')?.addEventListener('change', (e) => {
    if (e.target.files?.[0]) handleIncomingPhotoFile(e.target.files[0]);
    e.target.value = '';
  });

  // Drag & Drop on camera modal + Global Ctrl+V Paste
  const dropZone = document.getElementById('camera-dropzone');
  dropZone?.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  dropZone?.addEventListener('drop', (e) => {
    e.preventDefault();
    if (e.dataTransfer?.files?.[0]) handleIncomingPhotoFile(e.dataTransfer.files[0]);
  });

  window.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items || [];
    for (const it of items) {
      if (it.type.startsWith('image/')) {
        const blob = it.getAsFile();
        if (blob) {
          document.getElementById('modal-camera').hidden = false;
          handleIncomingPhotoFile(blob);
          break;
        }
      }
    }
  });

  // Picker search input
  document.getElementById('picker-search-input')?.addEventListener('input', (e) => {
    renderPickerResults(e.target.value);
  });

  // Header buttons
  document.getElementById('btn-open-history')?.addEventListener('click', openHistoryModal);
  document.getElementById('btn-save-in-history')?.addEventListener('click', () => {
    recordCurrentOpponentToHistory('手動記録');
    renderHistoryList();
    showToast('現在の相手6体を記録しました');
  });

  document.getElementById('btn-open-api')?.addEventListener('click', () => openApiModal(null));
  document.getElementById('btn-save-api')?.addEventListener('click', async () => {
    const keyVal = document.getElementById('api-key-input').value;
    const modVal = document.getElementById('api-model-select').value;
    setSavedApiKey(keyVal);
    setSavedModel(modVal);
    document.getElementById('modal-api').hidden = true;
    renderHeaderState();
    showToast(keyVal.trim() ? 'Gemini APIキーをブラウザに保存しました' : 'APIキーを削除しました');

    if (keyVal.trim() && pendingPhotoForRetry) {
      const retry = pendingPhotoForRetry;
      pendingPhotoForRetry = null;
      try {
        state.currentPhoto = {
          visionDataUrl: retry.visionDataUrl,
          thumbDataUrl: retry.thumbDataUrl,
          statusText: '🤖 AIで相手編成を解析中...',
        };
        renderPhotoStrip();
        const { ids, usedModel } = await recognizeTeamFromPhoto({
          apiKey: keyVal.trim(),
          preferredModel: modVal,
          base64Data: retry.base64Data,
          mimeType: retry.mimeType,
          dexPokemon: state.dex.pokemon,
          topOrderIds: state.topOrderIds,
        });
        if (ids.length) {
          const nextOpp = [null, null, null, null, null, null];
          ids.slice(0, 6).forEach((pid, i) => {
            nextOpp[i] = createFighterFromStats(pid);
          });
          state.oppTeam = nextOpp;
          state.oppIdx = 0;
          state.activeOppMove = '';
          syncDefaultMoves();
          saveOppTeam();
          state.currentPhoto.statusText = `✅ AI読取完了 (${ids.length}体)`;
          recordCurrentOpponentToHistory(`写真AI読取 (${usedModel})`, retry.thumbDataUrl);
          renderAll();
          showToast(`相手編成 (${ids.length}体) を自動入力しました！`);
        }
      } catch (err) {
        showToast(err.message || '認識に失敗しました');
      }
    }
  });

  document.getElementById('btn-clear-api')?.addEventListener('click', () => {
    document.getElementById('api-key-input').value = '';
    setSavedApiKey('');
    renderHeaderState();
    showToast('保存済みのAPIキーを消去しました');
  });

  // Theme toggle
  document.getElementById('btn-theme-toggle')?.addEventListener('click', () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    if (isDark) {
      document.documentElement.removeAttribute('data-theme');
      localStorage.setItem(STORAGE_THEME, 'light');
    } else {
      document.documentElement.setAttribute('data-theme', 'dark');
      localStorage.setItem(STORAGE_THEME, 'dark');
    }
  });

  // Mobile 2-Tab switcher
  document.querySelectorAll('[data-mob-tab-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-mob-tab-btn');
      state.mobTab = tab;
      document.getElementById('workspace-grid')?.setAttribute('data-mob-tab', tab);
      document.querySelectorAll('[data-mob-tab-btn]').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-mob-tab-btn') === tab);
      });
    });
  });

  // Close modal buttons & backdrop clicks
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-close-modal');
      document.getElementById(id).hidden = true;
    });
  });
  document.querySelectorAll('.modal-backdrop').forEach((bd) => {
    bd.addEventListener('click', (e) => {
      if (e.target === bd) bd.hidden = true;
    });
  });

  // Keyboard shortcuts for PC speed (1-6 switches Opponent slot, / opens picker, Esc closes modal)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop').forEach((m) => {
        m.hidden = true;
      });
      return;
    }
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    if (e.key >= '1' && e.key <= '6') {
      const idx = Number(e.key) - 1;
      if (state.oppTeam[idx]) {
        state.oppIdx = idx;
        state.activeOppMove = '';
        syncDefaultMoves();
        renderAll();
      } else {
        openPokemonPicker('opp', idx);
      }
    } else if (e.key === '/') {
      e.preventDefault();
      openPokemonPicker('opp', state.oppIdx);
    }
  });
}

init();
