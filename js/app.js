/**
 * ポケ戦ナビ SV — API-Key-Free Team Photo Scanner, Usage Ranking Viewer & Gen 9 Damage Cockpit
 * Covers All 1,025 National Dex Species (1,291 Forms) + Latest SV Ranked Singles Stats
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
  LAYOUT_PRESETS,
  loadSpriteSignatures,
  preparePhotoCanvas,
  captureCanvasFromVideo,
  autoDetectOpponentRegion,
  computeSlotBoxes,
  matchSixSlotsVisually,
  detectPokemonNamesViaLocalOcr,
} from './vision.js';

const STORAGE_MY_TEAM = 'pbt_my_team_v2';
const STORAGE_OPP_TEAM = 'pbt_opp_team_v2';
const STORAGE_HISTORY = 'pbt_battle_history_v2';
const STORAGE_THEME = 'pbt_theme_v1';

const SPRITE_BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';
const HOME_SPRITE_BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/home/';
const SV_ICON_BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-ix/scarlet-violet/icons/';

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
  latestStats: null,
  statMap: new Map(),
  rankMap: new Map(),
  topOrderIds: [],
  allDexOrderedIds: [],

  oppTeam: [null, null, null, null, null, null],
  oppIdx: 0,

  myTeam: [],
  myIdx: 0,

  direction: 'def',
  activeOppMove: '',
  activeMyMove: '',

  env: {
    weather: '',
    terrain: '',
    screen: false,
    isCrit: false,
    hazardPct: 0,
  },

  currentPhoto: null,
  history: [],

  // Scanner state (100% client-side, zero API key)
  scanSession: null, // { canvas, thumbDataUrl, visionDataUrl, presetKey, region, slots, ocrOverrides }

  // Picker state
  pickerContext: null, // { target: 'opp' | 'my-edit' | 'scan-slot', slotIndex: number }
  pickerSortMode: 'usage', // 'usage' | 'dex'
  pickerFilteredIds: [],
  pickerRenderedCount: 0,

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

  const rawMoves = (st?.moves || []).map(([m]) => m).filter((m) => state.dex.moves[m]);
  const atkMoves = rawMoves.filter((m) => state.dex.moves[m]?.cat !== 'Z');
  const moves = rawMoves.slice(0, 4);
  if (moves.length === 0) {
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
  try {
    const rawH = JSON.parse(localStorage.getItem(STORAGE_HISTORY) || '[]');
    if (Array.isArray(rawH)) state.history = rawH;
  } catch {}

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
  try { localStorage.setItem(STORAGE_MY_TEAM, JSON.stringify(state.myTeam)); } catch {}
}

function saveOppTeam() {
  try { localStorage.setItem(STORAGE_OPP_TEAM, JSON.stringify(state.oppTeam)); } catch {}
}

function saveHistory() {
  try {
    localStorage.setItem(STORAGE_HISTORY, JSON.stringify(state.history.slice(0, 20)));
  } catch {
    for (let i = state.history.length - 1; i >= 5; i--) {
      if (state.history[i]) state.history[i].thumb = null;
    }
    try { localStorage.setItem(STORAGE_HISTORY, JSON.stringify(state.history.slice(0, 15))); } catch {}
  }
}

function recordCurrentOpponentToHistory(sourceLabel = '編成記録', thumbDataUrl = null) {
  const validIds = state.oppTeam.filter(Boolean).map((f) => f.id);
  if (!validIds.length) {
    showToast('記録する相手ポケモンが選択されていません');
    return;
  }
  const topRecent = state.history[0];
  if (
    topRecent &&
    JSON.stringify(topRecent.ids) === JSON.stringify(validIds) &&
    Date.now() - topRecent.ts < 6000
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
    ids: validIds,
    thumb: thumbDataUrl || state.currentPhoto?.thumbDataUrl || null,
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

/* ==========================================================================
   Rendering Functions
   ========================================================================== */

function renderAll() {
  renderOppSlots();
  renderPhotoStrip();
  renderLeftStatsPane();
  renderRightCalcPane();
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
        <button type="button" class="opp-slot ${isActive ? 'active' : ''}" data-opp-slot="${idx}" id="opp-slot-${idx}" title="${escapeHtml(pDex.ja)}（選択中をもう一度タップで変更）">
          ${teraDot}
          <img class="opp-slot-sprite" src="${spriteUrl(pDex)}" alt="${escapeHtml(pDex.ja)}" loading="eager" />
          <span class="opp-slot-name">${escapeHtml(pDex.ja.replace(/\(.*\)/, ''))}</span>
        </button>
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
  document.getElementById('photo-status-text').textContent = state.currentPhoto.statusText || '写真を記録しました';
}

function renderLeftStatsPane() {
  const container = document.getElementById('stats-pane-content');
  if (!container) return;

  const opp = getActiveOpp();
  if (!opp) {
    container.innerHTML = `
      <div style="padding:28px 12px;text-align:center;color:var(--ink-muted);">
        <p style="font-weight:800;font-size:0.94rem;margin:0 0 10px;">上の枠または「📷 写真で編成記録」から相手ポケモンを選択してください</p>
        <button type="button" class="btn-primary" id="btn-empty-pick">🔍 全1025種からポケモンを選択</button>
      </div>
    `;
    document.getElementById('btn-empty-pick')?.addEventListener('click', () => openPokemonPicker('opp', state.oppIdx));
    return;
  }

  const pDex = state.dex.pokemon[opp.id];
  const st = state.statMap.get(opp.id);
  const regMeta = state.latestStats;

  const typeBadges = pDex.types
    .map((t) => `<span class="type-pill t-${t}">${TYPE_JA[t]}</span>`)
    .join('');

  const teraActiveBadge =
    opp.tera && opp.tera !== 'none'
      ? `<span class="type-pill t-${opp.tera}">テラス中: ${TYPE_JA[opp.tera]}</span>`
      : '';

  const rankText = st && st.rank > 0
    ? `公式使用率 ${st.rank}位`
    : st
    ? `公式HOME集計（151位以下）`
    : `図鑑No.${pDex.num}（全種ダメ計対応）`;

  const bsHtml = STAT_KEYS.map((k, i) => `<span class="bs-item"><span>${k}</span>${pDex.bs[i]}</span>`).join('');

  const teraList = st?.tera?.length
    ? st.tera
    : pDex.types.map((t, i) => [t, i === 0 ? 65 : 35]);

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
          <span class="tera-pct">${st?.tera?.length ? `${pct}%` : '一致'}</span>
        </button>
      `;
    })
    .join('');

  const movesList = st?.moves?.length
    ? st.moves
    : opp.moves.map((m) => [m, 0]);

  const movesHtml = movesList
    .map(([mId, pct], index) => {
      const mv = resolveDisplayMove(mId, opp);
      if (!mv) return '';
      const isCurrentCalcMove = state.direction === 'def' && state.activeOppMove === mId;
      const catLabel = mv.cat === 'P' ? '物理' : mv.cat === 'S' ? '特殊' : '変化';
      const bpLabel = mv.cat === 'Z' ? (BOOST_MOVE_EFFECTS[mId]?.label || '変化') : `威力${mv.bp || '-'}`;
      const pctLabel = pct > 0 ? `${pct}%` : '候補';
      return `
        <button type="button" class="move-row t-${mv.type} ${isCurrentCalcMove ? 'active' : ''}" data-tap-opp-move="${mId}">
          <span class="move-row-fill" style="width:${Math.min(100, pct || 35)}%"></span>
          <span class="move-row-left">
            <span class="move-rank">${index + 1}</span>
            <span class="type-pill t-${mv.type}">${TYPE_JA[mv.type]}</span>
            <span class="move-name">${escapeHtml(mv.ja)}</span>
          </span>
          <span class="move-meta">
            <span class="cat-tag cat-${mv.cat}">${catLabel}</span>
            <span class="bp-tag">${escapeHtml(bpLabel)}</span>
            <span class="move-pct">${pctLabel}</span>
          </span>
        </button>
      `;
    })
    .join('');

  const itemsHtml = (st?.items || [])
    .slice(0, 6)
    .map(([it, pct]) => {
      const act = opp.item === it;
      return `<button type="button" class="stat-chip ${act ? 'active' : ''}" data-set-opp-item="${it}">${escapeHtml(itemJa(it))} <span class="stat-chip-pct">${pct}%</span></button>`;
    })
    .join('');

  const abilsHtml = (st?.abilities?.length ? st.abilities : pDex.abilities.map((a) => [a, 0]))
    .map(([ab, pct]) => {
      const act = opp.ability === ab;
      return `<button type="button" class="stat-chip ${act ? 'active' : ''}" data-set-opp-abil="${ab}">${escapeHtml(abilityJa(ab))}${pct > 0 ? ` <span class="stat-chip-pct">${pct}%</span>` : ''}</button>`;
    })
    .join('');

  const spreadsHtml = (st?.spreads || [])
    .slice(0, 5)
    .map(([spStr, pct]) => {
      const parsed = parseSpread(spStr);
      const isAct = opp.nature === parsed.nature;
      const natJa = NATURES[parsed.nature]?.ja || parsed.nature;
      return `<button type="button" class="stat-chip ${isAct ? 'active' : ''}" data-set-opp-spread="${escapeHtml(spStr)}">${escapeHtml(natJa)} <span class="stat-chip-pct">${pct}%</span></button>`;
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
      <span class="sec-hint">技タップで即ダメ計（積み技はランク反映）</span>
    </div>
    <div class="moves-list">${movesHtml}</div>

    <div class="meta-subgrid">
      <div>
        <div class="sec-head"><h3 class="sec-title">🎒 持ち物 使用率順</h3></div>
        <div class="chip-wrap">${itemsHtml || '<span class="sec-hint">右欄から持ち物を選択可能</span>'}</div>
      </div>
      <div>
        <div class="sec-head"><h3 class="sec-title">✨ 特性・性格 使用率順</h3></div>
        <div class="chip-wrap" style="margin-bottom:6px;">${abilsHtml}</div>
        <div class="chip-wrap">${spreadsHtml}</div>
      </div>
    </div>

    <div style="margin-top:11px;font-size:0.71rem;color:var(--ink-muted);">
      集計元: ${escapeHtml(regMeta?.label || '')}（${(regMeta?.trainers || 0).toLocaleString()}人集計 / sv.pokedb.tokyo 準拠）
    </div>
  `;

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

  const guaranteedRemPct = Math.max(0, Math.min(100, (res.remMinHp / Math.max(1, res.defHp)) * 100));
  const maxRemPct = Math.max(0, Math.min(100, (res.remMaxHp / Math.max(1, res.defHp)) * 100));
  const rollSpanPct = Math.max(0, maxRemPct - guaranteedRemPct);
  const hpColor =
    guaranteedRemPct > 50 ? 'var(--hp-safe)' : guaranteedRemPct > 20 ? 'var(--hp-warn)' : 'var(--hp-danger)';

  const dmgLineText =
    res.kind === 'damage' || res.kind === 'fixed'
      ? `${res.minDmg} 〜 ${res.maxDmg} ダメージ（${res.minPct}% 〜 ${res.maxPct}%）`
      : res.koText;

  // Update Mobile Live HUD inside Unified Sticky Shell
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
        badgeClass = simRes.koTier === 'ko-1' ? 'bad' : simRes.koTier === 'ko-2' ? 'warn' : 'good';
      } else {
        badgeClass = simRes.koTier === 'ko-1' ? 'good' : simRes.koTier === 'ko-2' ? 'warn' : 'bad';
      }
      if (simRes.kind === 'immune') {
        shortTag = '無効';
        badgeClass = isDefMode ? 'good' : 'bad';
      } else if (simRes.koText.startsWith('確定1発')) shortTag = '確1';
      else if (simRes.koText.startsWith('乱数1発')) shortTag = '乱1';
      else if (simRes.koText.startsWith('確定2発')) shortTag = '確2';
      else if (simRes.koText.startsWith('乱数2発')) shortTag = '乱2';
      else if (simRes.koText.startsWith('確定3発')) shortTag = '確3';

      return `
        <button type="button" class="my-slot ${idx === state.myIdx ? 'active' : ''}" data-my-slot="${idx}" id="my-slot-${idx}">
          <img class="my-slot-sprite" src="${spriteUrl(mDex)}" alt="${escapeHtml(mDex.ja)}" />
          <span class="my-slot-name">${escapeHtml(mDex.ja.replace(/\(.*\)/, ''))}</span>
          <span class="my-slot-ko ${badgeClass}">${escapeHtml(shortTag)}</span>
        </button>
      `;
    })
    .join('');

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
        <span>残HP: ${res.remMinHp} 〜 ${res.remMaxHp} / 実数値 H${res.defHp}${state.env.hazardPct > 0 ? ` (削り後 ${res.startHp})` : ''}</span>
        <span>${res.effWeather && res.effWeather !== 'none' ? `天候:${weatherJa(res.effWeather)} ` : ''}${res.effTerrain && res.effTerrain !== 'none' ? `場:${terrainJa(res.effTerrain)}` : ''}</span>
      </div>
      <div class="speed-strip">
        ${speCompareHtml}
      </div>
    </div>

    <div class="my-dock-section">
      <div class="sec-head" style="margin:8px 0 5px;">
        <h3 class="sec-title">🟦 自分のパーティ（${isDefMode ? '全員の被ダメ同時表示' : 'タップで攻撃役切替'}）</h3>
        <button type="button" class="mini-pill" id="btn-edit-my-team">✏️ マイPT編集</button>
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
  if (fighter?.moves) {
    for (const m of fighter.moves) topSet.add(m);
  }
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

  const teraOpts = [
    `<option value="none" ${fighter.tera === 'none' ? 'selected' : ''}>テラスなし</option>`,
    ...ALL_TYPES.map((t) => `<option value="${t}" ${fighter.tera === t ? 'selected' : ''}>テラス: ${TYPE_JA[t]}</option>`),
  ].join('');

  const itemPool = new Set(['none', fighter.item, ...(st?.items || []).map(([i]) => i), ...COMMON_COMP_ITEMS]);
  const itemOpts = [...itemPool]
    .filter(Boolean)
    .map((it) => `<option value="${it}" ${fighter.item === it ? 'selected' : ''}>${escapeHtml(itemJa(it))}</option>`)
    .join('');

  const abilPool = new Set([fighter.ability, ...(pDex.abilities || []), ...((st?.abilities || []).map(([a]) => a))]);
  const abilOpts = [...abilPool]
    .filter(Boolean)
    .map((ab) => `<option value="${ab}" ${fighter.ability === ab ? 'selected' : ''}>${escapeHtml(abilityJa(ab))}</option>`)
    .join('');

  const activeMoveId = state.direction === 'def' ? state.activeOppMove : state.activeMyMove;
  const activeMove = state.dex.moves[activeMoveId];
  const isPhysMove = activeMove?.cat === 'P';
  const relStatIdx = isAttacker ? (isPhysMove ? 1 : 3) : (isPhysMove ? 2 : 4);
  const relLabel = STAT_KEYS[relStatIdx];
  const curRank = fighter.ranks?.[relStatIdx] || 0;

  const rankSteps = [-2, -1, 0, 1, 2]
    .map((rk) => {
      const lbl = rk > 0 ? `+${rk}` : `${rk}`;
      return `<button type="button" class="rk-btn ${curRank === rk ? 'active' : ''}" data-rank-${side}="${relStatIdx}:${rk}">${lbl}</button>`;
    })
    .join('');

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
      <div style="margin-top:7px;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
        <span style="font-size:0.7rem;color:var(--ink-muted);font-weight:700;">実数値 ${stats.join('-')}</span>
        <div style="display:flex;gap:4px;">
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
    <div style="padding:6px 4px;min-width:0;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:0.74rem;font-weight:800;flex-wrap:wrap;gap:4px;">
        <span>${side === 'opp' ? '🟥 相手' : '🟦 自分'} (${escapeHtml(pDex.ja)})</span>
        <span style="color:${totalEv > 510 ? 'var(--accent-red)' : 'var(--ink-muted)'};">合計 ${totalEv}/508</span>
      </div>
      <select class="ctrl-select" style="margin-bottom:6px;" data-nature-${side}>${natOpts}</select>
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

  document.getElementById('btn-edit-my-team')?.addEventListener('click', openMyTeamModal);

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
   Complete All-1025 Pokémon Search & Progressive Infinite Scroll Picker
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

  if (target === 'opp' || target === 'scan-slot') {
    title.textContent = `相手の枠 ${slotIndex + 1} を選択（全国図鑑No.1〜1025 全対応）`;
  } else {
    title.textContent = `自分の枠 ${slotIndex + 1} のポケモンを選択`;
  }

  modal.hidden = false;
  input.value = '';
  updatePickerList('');
  setTimeout(() => input.focus(), 30);
}

function updatePickerList(query) {
  const q = normalizeSearchQuery(query);
  const isNumeric = /^\d+$/.test(q);

  let baseIds;
  if (state.pickerSortMode === 'dex') {
    baseIds = state.allDexOrderedIds;
  } else {
    // Usage rank first, followed by remaining National Dex Pokémon so all 1,291 are always reachable!
    const rankedSet = new Set(state.topOrderIds);
    baseIds = [...state.topOrderIds, ...state.allDexOrderedIds.filter((id) => !rankedSet.has(id))];
  }

  if (!q) {
    state.pickerFilteredIds = baseIds;
  } else {
    state.pickerFilteredIds = baseIds.filter((id) => {
      const p = state.dex.pokemon[id];
      if (!p) return false;
      if (isNumeric && String(p.num).startsWith(q)) return true;
      if (p.hira.includes(q) || p.ja.toLowerCase().includes(q) || p.en.toLowerCase().includes(q) || p.id.includes(q)) {
        return true;
      }
      return (p.aliases || []).some((al) => normalizeSearchQuery(al).includes(q));
    });
  }

  const countLbl = document.getElementById('picker-count-label');
  if (countLbl) {
    countLbl.textContent = `該当 ${state.pickerFilteredIds.length.toLocaleString()} 種（全1025種＋フォルム）`;
  }

  const grid = document.getElementById('picker-grid');
  if (!grid) return;
  grid.innerHTML = '';
  grid.scrollTop = 0;
  state.pickerRenderedCount = 0;

  if (!state.pickerFilteredIds.length) {
    grid.innerHTML = `<p style="grid-column:1/-1;text-align:center;color:var(--ink-muted);padding:18px;font-weight:700;">該当するポケモンが見つかりません</p>`;
    return;
  }

  appendMorePickerItems(120);
}

function appendMorePickerItems(batchSize = 120) {
  const grid = document.getElementById('picker-grid');
  if (!grid) return;
  const start = state.pickerRenderedCount;
  if (start >= state.pickerFilteredIds.length) return;

  const slice = state.pickerFilteredIds.slice(start, start + batchSize);
  state.pickerRenderedCount += slice.length;

  const frag = document.createDocumentFragment();
  for (const id of slice) {
    const p = state.dex.pokemon[id];
    const st = state.statMap.get(id);
    const rankInfo = st && st.rank > 0 ? `使用率 ${st.rank}位` : `No.${p.num}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'picker-item';
    btn.setAttribute('data-pick-poke', id);
    btn.innerHTML = `
      <img src="${spriteUrl(p)}" alt="${escapeHtml(p.ja)}" loading="lazy" />
      <span class="picker-item-name">${escapeHtml(p.ja)}</span>
      <span class="picker-item-rank">${escapeHtml(rankInfo)}</span>
    `;
    btn.addEventListener('click', () => onPokemonPicked(id));
    frag.appendChild(btn);
  }
  grid.appendChild(frag);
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
  } else if (ctx.target === 'scan-slot') {
    if (state.scanSession?.slots?.[ctx.slotIndex]) {
      const sl = state.scanSession.slots[ctx.slotIndex];
      sl.pickedId = pokeId;
      if (!sl.candidates.includes(pokeId)) sl.candidates.unshift(pokeId);
      state.scanSession.ocrOverrides.set(ctx.slotIndex, pokeId);
      applyScannedSlotsToOpponentTeam();
      renderScanSlotsList();
    }
    document.getElementById('modal-picker').hidden = true;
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
   API-Key-Free Live Camera Guide + Auto-Detect + Free-Drag Photo Scanner
   ========================================================================== */

let liveCamStream = null;
let dragState = null; // { startX, startY, curX, curY } in normalized 0..1 coords

async function startLiveCamera() {
  const stage = document.getElementById('live-cam-stage');
  const viewport = document.getElementById('live-cam-viewport');
  const video = document.getElementById('live-cam-video');
  if (!navigator.mediaDevices?.getUserMedia || !video) {
    // Graceful fallback to native camera file picker
    document.getElementById('input-camera-capture')?.click();
    return;
  }
  try {
    stopLiveCamera();
    liveCamStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
      },
      audio: false,
    });
    video.srcObject = liveCamStream;
    const syncOrientation = () => {
      if (!viewport || !video.videoWidth || !video.videoHeight) return;
      viewport.classList.toggle('is-landscape', video.videoWidth > video.videoHeight * 1.1);
    };
    video.onloadedmetadata = syncOrientation;
    video.onresize = syncOrientation;
    await video.play();
    syncOrientation();
    stage.hidden = false;
  } catch (err) {
    showToast('カメラ権限がないため画像選択モードを開きます');
    document.getElementById('input-camera-capture')?.click();
  }
}

function stopLiveCamera() {
  if (liveCamStream) {
    liveCamStream.getTracks().forEach((t) => t.stop());
    liveCamStream = null;
  }
  const video = document.getElementById('live-cam-video');
  if (video) video.srcObject = null;
  const stage = document.getElementById('live-cam-stage');
  if (stage) stage.hidden = true;
}

async function runScannerOnPrepared(prepared, initialRegionOverride = null) {
  const workspace = document.getElementById('scanner-workspace');
  const statusBox = document.getElementById('scan-status-box');
  workspace.hidden = false;
  if (statusBox) statusBox.textContent = '🔍 画面内の相手6体エリアを自動検出しています...';

  const sigs = await loadSpriteSignatures();
  const autoRegion = initialRegionOverride || autoDetectOpponentRegion(prepared.canvas);

  state.scanSession = {
    canvas: prepared.canvas,
    visionDataUrl: prepared.visionDataUrl,
    thumbDataUrl: prepared.thumbDataUrl,
    presetKey: initialRegionOverride ? 'col-6' : 'auto',
    region: { ...autoRegion },
    sigs,
    slots: [],
    ocrOverrides: new Map(),
  };

  syncScanControlsFromRegion();
  executeVisualMatchPass();

  if (statusBox) {
    statusBox.textContent = `✅ ${autoRegion.autoLabel || '6枠を自動検出しました（ズレたら写真上をなぞって調整可）'}`;
  }

  // Parallel local Japanese OCR (zero API key)
  detectPokemonNamesViaLocalOcr(prepared.canvas, state.dex.pokemon, state.rankMap)
    .then((ocrHits) => {
      if (!state.scanSession || state.scanSession.canvas !== prepared.canvas) return;
      if (ocrHits.length >= 1) {
        ocrHits.slice(0, 6).forEach((hit, idx) => {
          state.scanSession.ocrOverrides.set(idx, hit.id);
          if (state.scanSession.slots[idx]) {
            state.scanSession.slots[idx].pickedId = hit.id;
            if (!state.scanSession.slots[idx].candidates.includes(hit.id)) {
              state.scanSession.slots[idx].candidates.unshift(hit.id);
            }
          }
        });
        applyScannedSlotsToOpponentTeam();
        renderScanSlotsList();
        if (statusBox) {
          statusBox.textContent = `✨ 自動検出＋文字認識で ${ocrHits.length}体の名前も確認・反映しました！`;
        }
      }
    })
    .catch(() => {});
}

async function handleIncomingPhotoFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('画像ファイルを選択してください');
    return;
  }
  stopLiveCamera();
  try {
    const prepared = await preparePhotoCanvas(file);
    await runScannerOnPrepared(prepared, null);
  } catch (err) {
    const statusBox = document.getElementById('scan-status-box');
    if (statusBox) statusBox.textContent = `⚠️ ${err.message || '画像の解析に失敗しました'}`;
    showToast(err.message || '画像の解析に失敗しました');
  }
}

function syncScanControlsFromRegion() {
  if (!state.scanSession) return;
  document.querySelectorAll('[data-scan-preset]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-scan-preset') === state.scanSession.presetKey);
  });
}

function executeVisualMatchPass() {
  const sess = state.scanSession;
  if (!sess) return;

  const slots = matchSixSlotsVisually({
    canvas: sess.canvas,
    region: sess.region,
    sigs: sess.sigs,
    dexPokemon: state.dex.pokemon,
    rankMap: state.rankMap,
  });

  for (const [idx, overrideId] of sess.ocrOverrides.entries()) {
    if (slots[idx]) {
      slots[idx].pickedId = overrideId;
      if (!slots[idx].candidates.includes(overrideId)) {
        slots[idx].candidates.unshift(overrideId);
      }
    }
  }

  sess.slots = slots;
  drawScanOverlayCanvas();
  renderScanSlotsList();
  applyScannedSlotsToOpponentTeam();
}

function drawScanOverlayCanvas(previewDragRect = null) {
  const sess = state.scanSession;
  const outCanvas = document.getElementById('scan-overlay-canvas');
  if (!sess || !outCanvas) return;

  outCanvas.width = sess.canvas.width;
  outCanvas.height = sess.canvas.height;
  outCanvas.style.aspectRatio = `${sess.canvas.width} / ${sess.canvas.height}`;
  const ctx = outCanvas.getContext('2d');
  ctx.drawImage(sess.canvas, 0, 0);

  const activeRegion = previewDragRect
    ? { cols: sess.region.cols || 1, rows: sess.region.rows || 6, ...previewDragRect }
    : sess.region;

  const boxes = computeSlotBoxes(sess.canvas.width, sess.canvas.height, activeRegion);
  const baseDim = Math.max(sess.canvas.width, sess.canvas.height);
  const lineW = Math.max(2, Math.round(baseDim / 280));
  const fontSz = Math.max(15, Math.round(baseDim / 42));

  boxes.forEach((b, i) => {
    if (previewDragRect) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = lineW;
      ctx.setLineDash([]);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(b.x, b.y, fontSz * 1.35, fontSz * 1.2);
      ctx.fillStyle = '#38bdf8';
      ctx.font = `900 ${fontSz}px sans-serif`;
      ctx.fillText(String(i + 1), b.x + fontSz * 0.32, b.y + fontSz * 0.95);
      return;
    }

    // Subtle dashed outline for the 6-row card band
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.45)';
    ctx.lineWidth = Math.max(1.5, lineW * 0.7);
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.setLineDash([]);

    // Crisp bright-green lock-on box directly around the isolated Pokémon icon (excluding Lv.50!)
    const ib = sess.slots?.[i]?.iconBox || b;
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = lineW;
    ctx.strokeRect(ib.x, ib.y, ib.w, ib.h);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(ib.x, Math.max(0, ib.y - fontSz * 0.15), fontSz * 1.3, fontSz * 1.15);
    ctx.fillStyle = '#4ade80';
    ctx.font = `900 ${fontSz}px sans-serif`;
    ctx.fillText(String(i + 1), ib.x + fontSz * 0.3, Math.max(fontSz * 0.85, ib.y + fontSz * 0.85));
  });
}

function renderScanSlotsList() {
  const listEl = document.getElementById('scan-slots-list');
  const sess = state.scanSession;
  if (!listEl || !sess) return;

  listEl.innerHTML = sess.slots
    .map((sl, idx) => {
      const picked = state.dex.pokemon[sl.pickedId];
      const candsHtml = sl.candidates
        .slice(0, 4)
        .map((cid) => {
          const cp = state.dex.pokemon[cid];
          if (!cp) return '';
          const act = cid === sl.pickedId;
          return `
            <button type="button" class="cand-btn ${act ? 'active' : ''}" data-scan-cand="${idx}:${cid}" title="${escapeHtml(cp.ja)}">
              <img src="${spriteUrl(cp)}" alt="${escapeHtml(cp.ja)}" />
              <span>${escapeHtml(cp.ja.replace(/\(.*\)/, '').slice(0, 5))}</span>
            </button>
          `;
        })
        .join('');

      return `
        <div class="scan-slot-row">
          <img class="scan-crop-img" src="${sl.cropUrl}" alt="枠${idx + 1}切抜" />
          <div class="scan-picked-box">
            <img src="${spriteUrl(picked)}" alt="${escapeHtml(picked?.ja || '')}" />
            <span class="scan-picked-name">${idx + 1}. ${escapeHtml(picked?.ja || '-')}</span>
          </div>
          <div class="scan-cands-wrap">
            ${candsHtml}
            <button type="button" class="cand-btn" data-scan-search="${idx}" title="全1025種から検索">🔍他</button>
          </div>
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll('[data-scan-cand]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [sIdxStr, cid] = btn.getAttribute('data-scan-cand').split(':');
      const sIdx = Number(sIdxStr);
      sess.slots[sIdx].pickedId = cid;
      sess.ocrOverrides.set(sIdx, cid);
      applyScannedSlotsToOpponentTeam();
      renderScanSlotsList();
    });
  });

  listEl.querySelectorAll('[data-scan-search]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sIdx = Number(btn.getAttribute('data-scan-search'));
      openPokemonPicker('scan-slot', sIdx);
    });
  });
}

function applyScannedSlotsToOpponentTeam() {
  const sess = state.scanSession;
  if (!sess) return;
  const nextOpp = [null, null, null, null, null, null];
  sess.slots.slice(0, 6).forEach((sl, i) => {
    if (state.dex.pokemon[sl.pickedId]) {
      nextOpp[i] = createFighterFromStats(sl.pickedId);
    }
  });
  state.oppTeam = nextOpp;
  state.oppIdx = 0;
  state.activeOppMove = '';
  syncDefaultMoves();
  saveOppTeam();

  const names = sess.slots.map((s) => state.dex.pokemon[s.pickedId]?.ja || '').filter(Boolean).join(' / ');
  state.currentPhoto = {
    visionDataUrl: sess.visionDataUrl,
    thumbDataUrl: sess.thumbDataUrl,
    statusText: `📷 読取編成: ${names}`,
  };
  renderAll();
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

  const moveSelects = [0, 1, 2, 3]
    .map((mIdx) => {
      const curM = cur.moves?.[mIdx] || '';
      const opts = buildMoveDropdownOptions(cur.id, curM, cur);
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
        <label style="font-size:0.75rem;font-weight:700;">性格<select class="ctrl-select" style="margin-top:3px;" id="myedit-nature">${natOpts}</select></label>
        <label style="font-size:0.75rem;font-weight:700;">持ち物<select class="ctrl-select" style="margin-top:3px;" id="myedit-item">${itemOpts}</select></label>
        <label style="font-size:0.75rem;font-weight:700;">特性<select class="ctrl-select" style="margin-top:3px;" id="myedit-abil">${abilOpts}</select></label>
      </div>

      <div style="font-size:0.76rem;font-weight:800;margin-bottom:5px;">努力値（H / A / B / C / D / S）</div>
      <div style="display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;margin-bottom:10px;">
        ${STAT_KEYS.map(
          (sk, i) => `
          <label style="font-size:0.71rem;font-weight:800;text-align:center;">
            ${sk}
            <input type="number" class="ctrl-input" style="text-align:center;padding:0 2px;" min="0" max="252" step="4" value="${cur.evs[i]}" data-myedit-ev="${i}" />
          </label>
        `
        ).join('')}
      </div>

      <div style="font-size:0.76rem;font-weight:800;margin-bottom:5px;">覚えている4つの技（与ダメ計算でワンタップ選択可能）</div>
      <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px;">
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
   Battle History Modal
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
    listEl.innerHTML = `<p style="text-align:center;color:var(--ink-muted);padding:20px;font-weight:700;">まだ記録された相手編成はありません。「📷 写真で編成記録」または「💾 記録」で保存されます。</p>`;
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
        ? `<img src="${item.thumb}" alt="撮影サムネイル" style="width:54px;height:34px;object-fit:cover;border-radius:4px;border:1px solid var(--border-strong);" />`
        : '';

      return `
        <div class="history-card">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${thumbImg}
            <div class="history-sprites">${sprites}</div>
            <div style="font-size:0.73rem;color:var(--ink-muted);font-weight:700;">
              ${escapeHtml(dateStr)} ・ ${escapeHtml(item.source || '')}
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="hdr-btn" data-load-history="${idx}">📂 読込</button>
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
   Initialization & Global Event Wiring
   ========================================================================== */

async function init() {
  const savedTheme = localStorage.getItem(STORAGE_THEME);
  if (savedTheme === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  }

  // Keep desktop sticky calc-pane dynamically offset below sticky-top-shell so they never collide
  const shellEl = document.getElementById('sticky-top-shell');
  if (shellEl && window.ResizeObserver) {
    const ro = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--sticky-shell-h', `${shellEl.offsetHeight}px`);
    });
    ro.observe(shellEl);
  }

  try {
    loadSpriteSignatures().catch(() => {});
    const [dexRes, statsRes] = await Promise.all([
      fetch('./data/dex.json'),
      fetch('./data/stats-latest.json'),
    ]);
    state.dex = await dexRes.json();
    state.latestStats = await statsRes.json();

    state.statMap = new Map();
    state.rankMap = new Map();
    state.topOrderIds = [];
    for (const p of state.latestStats.pokemon) {
      state.statMap.set(p.id, p);
      state.rankMap.set(p.id, p.rank);
      state.topOrderIds.push(p.id);
    }

    // National Dex sorted order (#1 .. #1025)
    state.allDexOrderedIds = Object.values(state.dex.pokemon)
      .sort((a, b) => (a.num !== b.num ? a.num - b.num : a.ja.localeCompare(b.ja, 'ja')))
      .map((p) => p.id);

    const regBadge = document.getElementById('reg-badge');
    if (regBadge && state.dex.regulation) {
      regBadge.textContent = `${state.dex.regulation.label}`;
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
  document.getElementById('opp-slots')?.addEventListener('click', (e) => {
    const slotEl = e.target.closest('[data-opp-slot]');
    if (!slotEl) return;
    const idx = Number(slotEl.getAttribute('data-opp-slot'));
    if (!state.oppTeam[idx]) {
      openPokemonPicker('opp', idx);
    } else if (state.oppIdx === idx) {
      openPokemonPicker('opp', idx);
    } else {
      state.oppIdx = idx;
      state.activeOppMove = '';
      syncDefaultMoves();
      renderAll();
    }
  });

  document.getElementById('btn-open-camera')?.addEventListener('click', () => {
    document.getElementById('modal-camera').hidden = false;
  });

  document.getElementById('btn-reopen-scanner')?.addEventListener('click', () => {
    document.getElementById('modal-camera').hidden = false;
  });
  document.getElementById('photo-thumb')?.addEventListener('click', () => {
    document.getElementById('modal-camera').hidden = false;
  });

  document.getElementById('btn-start-live-cam')?.addEventListener('click', startLiveCamera);
  document.getElementById('btn-stop-live-cam')?.addEventListener('click', stopLiveCamera);
  document.getElementById('btn-live-shutter')?.addEventListener('click', async () => {
    const video = document.getElementById('live-cam-video');
    const guideEl = document.getElementById('live-cam-guide-col');
    if (!video || !video.videoWidth) return;
    // Exact 1:1 projection of rendered guide box into native video frame (0px drift on portrait & landscape!)
    const prepared = captureCanvasFromVideo(video, guideEl);
    stopLiveCamera();
    await runScannerOnPrepared(
      prepared,
      prepared.lockedRegion
        ? {
            ...prepared.lockedRegion,
            autoLabel: 'ライブカメラの緑枠からズレなしで6体を読取しました（アイコン自動切り出し済）',
          }
        : null
    );
  });

  document.getElementById('btn-confirm-scan')?.addEventListener('click', () => {
    stopLiveCamera();
    recordCurrentOpponentToHistory('写真スキャン記録', state.scanSession?.thumbDataUrl || null);
    document.getElementById('modal-camera').hidden = true;
    showToast('相手編成6体を記録しました！');
  });

  // Direct Touch / Mouse Free-Drag Bounding Box on #scan-overlay-canvas
  const scanCanvas = document.getElementById('scan-overlay-canvas');
  const getNormCanvasPoint = (e) => {
    const rect = scanCanvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { nx, ny };
  };

  scanCanvas?.addEventListener('pointerdown', (e) => {
    if (!state.scanSession) return;
    e.preventDefault();
    scanCanvas.setPointerCapture(e.pointerId);
    const { nx, ny } = getNormCanvasPoint(e);
    dragState = { startX: nx, startY: ny, curX: nx, curY: ny };
  });

  scanCanvas?.addEventListener('pointermove', (e) => {
    if (!dragState || !state.scanSession) return;
    e.preventDefault();
    const { nx, ny } = getNormCanvasPoint(e);
    dragState.curX = nx;
    dragState.curY = ny;
    const x = Math.min(dragState.startX, dragState.curX);
    const y = Math.min(dragState.startY, dragState.curY);
    const w = Math.max(0.05, Math.abs(dragState.curX - dragState.startX));
    const h = Math.max(0.05, Math.abs(dragState.curY - dragState.startY));
    drawScanOverlayCanvas({ x, y, w, h });
  });

  const finishCanvasDrag = () => {
    if (!dragState || !state.scanSession) return;
    const dx = Math.abs(dragState.curX - dragState.startX);
    const dy = Math.abs(dragState.curY - dragState.startY);
    const d = dragState;
    dragState = null;
    if (dx < 0.04 && dy < 0.04) {
      drawScanOverlayCanvas();
      return;
    }
    const x = Math.min(d.startX, d.curX);
    const y = Math.min(d.startY, d.curY);
    const w = Math.max(0.06, Math.min(1 - x, dx));
    const h = Math.max(0.06, Math.min(1 - y, dy));
    const pixelAspect = (w * state.scanSession.canvas.width) / Math.max(1, h * state.scanSession.canvas.height);
    let cols = state.scanSession.region.cols || 1;
    let rows = state.scanSession.region.rows || 6;
    if (state.scanSession.presetKey === 'auto') {
      if (pixelAspect > 2.2) { cols = 6; rows = 1; }
      else if (pixelAspect > 1.25) { cols = 2; rows = 3; }
      else { cols = 1; rows = 6; }
    }
    state.scanSession.region = { cols, rows, x, y, w, h };
    state.scanSession.ocrOverrides.clear();
    executeVisualMatchPass();
    const statusBox = document.getElementById('scan-status-box');
    if (statusBox) statusBox.textContent = '✅ 指定した範囲から6体を再読取しました！';
  };

  scanCanvas?.addEventListener('pointerup', finishCanvasDrag);
  scanCanvas?.addEventListener('pointercancel', finishCanvasDrag);

  // Scanner layout preset buttons
  document.querySelectorAll('[data-scan-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.scanSession) return;
      const key = btn.getAttribute('data-scan-preset');
      state.scanSession.presetKey = key;
      state.scanSession.ocrOverrides.clear();
      if (key === 'auto') {
        state.scanSession.region = autoDetectOpponentRegion(state.scanSession.canvas);
      } else {
        const preset = LAYOUT_PRESETS[key];
        if (!preset) return;
        state.scanSession.region = { ...preset };
      }
      syncScanControlsFromRegion();
      executeVisualMatchPass();
    });
  });

  document.getElementById('btn-quick-search')?.addEventListener('click', () => {
    const emptyIdx = state.oppTeam.findIndex((x) => !x);
    openPokemonPicker('opp', emptyIdx >= 0 ? emptyIdx : state.oppIdx);
  });

  document.getElementById('btn-save-opp-record')?.addEventListener('click', () => {
    recordCurrentOpponentToHistory('手動記録');
    showToast('現在の相手編成を履歴に保存しました');
  });

  const performClearOppTeam = () => {
    state.oppTeam = [null, null, null, null, null, null];
    state.oppIdx = 0;
    state.currentPhoto = null;
    saveOppTeam();
    renderAll();
    openPokemonPicker('opp', 0);
  };

  document.getElementById('btn-clear-opp-all')?.addEventListener('click', () => {
    const filled = state.oppTeam.filter(Boolean);
    if (!filled.length) {
      performClearOppTeam();
      return;
    }
    const modal = document.getElementById('modal-confirm-clear');
    const preview = document.getElementById('confirm-clear-preview');
    if (preview) {
      preview.innerHTML = filled
        .map((f) => {
          const p = state.dex.pokemon[f.id];
          if (!p) return '';
          return `<span class="confirm-team-chip"><img src="${spriteUrl(p)}" alt="${escapeHtml(p.ja)}" />${escapeHtml(p.ja)}</span>`;
        })
        .join('');
    }
    if (modal) modal.hidden = false;
  });

  document.getElementById('btn-confirm-clear-cancel')?.addEventListener('click', () => {
    const modal = document.getElementById('modal-confirm-clear');
    if (modal) modal.hidden = true;
  });

  document.getElementById('btn-confirm-clear-save')?.addEventListener('click', () => {
    recordCurrentOpponentToHistory('新規作成前に保存', state.currentPhoto?.thumbDataUrl || null);
    const modal = document.getElementById('modal-confirm-clear');
    if (modal) modal.hidden = true;
    performClearOppTeam();
    showToast('前の相手編成を履歴に保存してから新規作成しました');
  });

  document.getElementById('btn-confirm-clear-exec')?.addEventListener('click', () => {
    const modal = document.getElementById('modal-confirm-clear');
    if (modal) modal.hidden = true;
    performClearOppTeam();
    showToast('相手編成をクリアしました');
  });

  document.getElementById('btn-close-photo-strip')?.addEventListener('click', () => {
    state.currentPhoto = null;
    renderPhotoStrip();
  });

  document.getElementById('input-camera-capture')?.addEventListener('change', (e) => {
    if (e.target.files?.[0]) handleIncomingPhotoFile(e.target.files[0]);
    e.target.value = '';
  });
  document.getElementById('input-file-gallery')?.addEventListener('change', (e) => {
    if (e.target.files?.[0]) handleIncomingPhotoFile(e.target.files[0]);
    e.target.value = '';
  });

  document.getElementById('btn-sample-scan')?.addEventListener('click', async () => {
    stopLiveCamera();
    const statusBox = document.getElementById('scan-status-box');
    document.getElementById('scanner-workspace').hidden = false;
    if (statusBox) statusBox.textContent = '🧪 SV実機準拠の相手パーティ写真（Lv.50表示あり）を生成中...';
    const sampleIds = ['koraidon', 'chienpao', 'tinglu', 'calyrexshadow', 'miraidon', 'fluttermane'];
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 800;
    const ctx = c.getContext('2d');
    // Dark desk background surrounding an off-center Switch screen
    ctx.fillStyle = '#0e121a';
    ctx.fillRect(0, 0, 1280, 800);
    // Switch screen area
    ctx.fillStyle = '#202a3e';
    ctx.fillRect(120, 90, 1020, 610);
    // Left player card (blue header + white body)
    ctx.fillStyle = '#e8eaee';
    ctx.fillRect(170, 130, 390, 530);
    ctx.fillStyle = '#266cc6';
    ctx.fillRect(170, 130, 390, 55);
    // Right opponent card (red header + white 6-row body with Lv.50 pills)
    const ox0 = 640, oy0 = 130, ow = 430, oh = 530;
    ctx.fillStyle = '#ececf0';
    ctx.fillRect(ox0, oy0, ow, oh);
    ctx.fillStyle = '#b9342a';
    ctx.fillRect(ox0, oy0, ow, 55);
    ctx.strokeStyle = '#b9342a';
    ctx.lineWidth = 8;
    ctx.strokeRect(ox0, oy0, ow, oh);

    const bodyY0 = oy0 + 62;
    const bodyH = oh - 72;
    const cellH = bodyH / 6;

    await Promise.all(
      sampleIds.map(
        (pid, i) =>
          new Promise((resolve) => {
            const p = state.dex.pokemon[pid];
            const im = new Image();
            im.crossOrigin = 'anonymous';
            im.onload = () => {
              const cy0 = Math.round(bodyY0 + i * cellH);
              // Subtle row separator line
              if (i > 0) {
                ctx.fillStyle = '#d4d6dc';
                ctx.fillRect(ox0 + 16, cy0, ow - 32, 2);
              }
              // Draw SV 2D icon preserving exact aspect ratio
              const scale = Math.min(72 / im.naturalWidth, 64 / im.naturalHeight);
              const dw = Math.round(im.naturalWidth * scale);
              const dh = Math.round(im.naturalHeight * scale);
              ctx.drawImage(im, ox0 + 34 + Math.round((72 - dw) / 2), cy0 + Math.round((cellH - dh) / 2), dw, dh);
              // Realistic gray Lv.50 pill + red gender icon (which Left-Blob Isolator strips automatically!)
              ctx.fillStyle = '#787e86';
              ctx.beginPath();
              ctx.roundRect(ox0 + 140, cy0 + Math.round(cellH / 2 - 14), 135, 28, 14);
              ctx.fill();
              ctx.fillStyle = '#f8fafc';
              ctx.font = '700 18px sans-serif';
              ctx.fillText('Lv.50', ox0 + 184, cy0 + Math.round(cellH / 2 + 6));
              ctx.fillStyle = '#be3e34';
              ctx.beginPath();
              ctx.arc(ox0 + 308, cy0 + Math.round(cellH / 2), 13, 0, Math.PI * 2);
              ctx.fill();
              resolve();
            };
            im.onerror = () => resolve();
            im.src = `${SV_ICON_BASE}${p.sprite || p.num}.png`;
          })
      )
    );

    c.toBlob((blob) => {
      if (blob) handleIncomingPhotoFile(blob);
    }, 'image/png');
  });

  const dropZone = document.getElementById('camera-dropzone');
  dropZone?.addEventListener('dragover', (e) => e.preventDefault());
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

  // Picker search & mode toggle & infinite scroll
  document.getElementById('picker-search-input')?.addEventListener('input', (e) => {
    updatePickerList(e.target.value);
  });

  document.getElementById('picker-mode-usage')?.addEventListener('click', () => {
    state.pickerSortMode = 'usage';
    document.getElementById('picker-mode-usage')?.classList.add('active');
    document.getElementById('picker-mode-dex')?.classList.remove('active');
    updatePickerList(document.getElementById('picker-search-input')?.value || '');
  });

  document.getElementById('picker-mode-dex')?.addEventListener('click', () => {
    state.pickerSortMode = 'dex';
    document.getElementById('picker-mode-dex')?.classList.add('active');
    document.getElementById('picker-mode-usage')?.classList.remove('active');
    updatePickerList(document.getElementById('picker-search-input')?.value || '');
  });

  document.getElementById('picker-grid')?.addEventListener('scroll', (e) => {
    const el = e.target;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 160) {
      appendMorePickerItems(120);
    }
  });

  document.getElementById('btn-open-history')?.addEventListener('click', openHistoryModal);
  document.getElementById('btn-save-in-history')?.addEventListener('click', () => {
    recordCurrentOpponentToHistory('編成記録');
    renderHistoryList();
    showToast('現在の相手6体を記録しました');
  });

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

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-close-modal');
      if (id === 'modal-camera') stopLiveCamera();
      document.getElementById(id).hidden = true;
    });
  });
  document.querySelectorAll('.modal-backdrop').forEach((bd) => {
    bd.addEventListener('click', (e) => {
      if (e.target === bd) {
        if (bd.id === 'modal-camera') stopLiveCamera();
        bd.hidden = true;
      }
    });
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const picker = document.getElementById('modal-picker');
      if (picker && !picker.hidden) {
        picker.hidden = true;
        return;
      }
      stopLiveCamera();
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
