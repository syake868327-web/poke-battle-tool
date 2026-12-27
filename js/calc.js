/**
 * Gen 9 (Pokémon Scarlet & Violet) Exact Lv.50 Stat, Speed & Damage Calculation Engine
 */

export const TYPE_JA = {
  normal: 'ノーマル',
  fire: 'ほのお',
  water: 'みず',
  electric: 'でんき',
  grass: 'くさ',
  ice: 'こおり',
  fighting: 'かくとう',
  poison: 'どく',
  ground: 'じめん',
  flying: 'ひこう',
  psychic: 'エスパー',
  bug: 'むし',
  rock: 'いわ',
  ghost: 'ゴースト',
  dragon: 'ドラゴン',
  dark: 'あく',
  steel: 'はがね',
  fairy: 'フェアリー',
  stellar: 'ステラ',
};

export const ALL_TYPES = Object.keys(TYPE_JA);

// Attacking type -> Defending type multiplier (only non-1x entries listed)
export const TYPE_CHART = {
  normal:   { rock: 0.5, ghost: 0, steel: 0.5 },
  fire:     { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
  water:    { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
  electric: { water: 2, electric: 0.5, grass: 0.5, ground: 0, flying: 2, dragon: 0.5 },
  grass:    { fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5 },
  ice:      { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
  fighting: { normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5 },
  poison:   { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
  ground:   { fire: 2, electric: 2, grass: 0.5, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
  flying:   { electric: 0.5, grass: 2, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
  psychic:  { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
  bug:      { fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5 },
  rock:     { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
  ghost:    { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
  dragon:   { dragon: 2, steel: 0.5, fairy: 0 },
  dark:     { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
  steel:    { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
  fairy:    { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 },
  stellar:  {},
};

export const NATURES = {
  Hardy:   { ja: 'がんばりや', short: '無補正', plus: -1, minus: -1 },
  Lonely:  { ja: 'さみしがり', short: 'さみし', plus: 1, minus: 2 },
  Brave:   { ja: 'ゆうかん',   short: '勇敢',   plus: 1, minus: 5 },
  Adamant: { ja: 'いじっぱり', short: '意地',   plus: 1, minus: 3 },
  Naughty: { ja: 'やんちゃ',   short: 'やんちゃ', plus: 1, minus: 4 },
  Bold:    { ja: 'ずぶとい',   short: '図太い', plus: 2, minus: 1 },
  Docile:  { ja: 'すなお',     short: 'すなお', plus: -1, minus: -1 },
  Relaxed: { ja: 'のんき',     short: '呑気',   plus: 2, minus: 5 },
  Impish:  { ja: 'わんぱく',   short: '腕白',   plus: 2, minus: 3 },
  Lax:     { ja: 'のうてんき', short: '能天気', plus: 2, minus: 4 },
  Timid:   { ja: 'おくびょう', short: '臆病',   plus: 5, minus: 1 },
  Hasty:   { ja: 'せっかち',   short: 'せっかち', plus: 5, minus: 2 },
  Serious: { ja: 'まじめ',     short: '真面目', plus: -1, minus: -1 },
  Jolly:   { ja: 'ようき',     short: '陽気',   plus: 5, minus: 3 },
  Naive:   { ja: 'むじゃき',   short: '無邪気', plus: 5, minus: 4 },
  Modest:  { ja: 'ひかえめ',   short: '控えめ', plus: 3, minus: 1 },
  Mild:    { ja: 'おっとり',   short: 'おっとり', plus: 3, minus: 2 },
  Quiet:   { ja: 'れいせい',   short: '冷静',   plus: 3, minus: 5 },
  Bashful: { ja: 'てれや',     short: 'てれや', plus: -1, minus: -1 },
  Rash:    { ja: 'うっかりや', short: 'うっかり', plus: 3, minus: 4 },
  Calm:    { ja: 'おだやか',   short: '穏やか', plus: 4, minus: 1 },
  Gentle:  { ja: 'おとなしい', short: 'おとなし', plus: 4, minus: 2 },
  Sassy:   { ja: 'なまいき',   short: '生意気', plus: 4, minus: 5 },
  Careful: { ja: 'しんちょう', short: '慎重',   plus: 4, minus: 3 },
  Quirky:  { ja: 'きまぐれ',   short: 'きまぐれ', plus: -1, minus: -1 },
};

export const STAT_KEYS = ['H', 'A', 'B', 'C', 'D', 'S'];

// Gen 5-9 4096-scale modifier rounding (0.5 rounds down)
function pokeRound(val, mod) {
  return Math.floor((val * mod + 2047) / 4096);
}

function chainMod(m1, m2) {
  return Math.floor((m1 * m2 + 2048) / 4096);
}

export function parseSpread(spreadStr) {
  // e.g. "Timid:4/0/0/252/0/252"
  const [natRaw, evPart] = String(spreadStr || 'Hardy:0/0/0/0/0/0').split(':');
  const nature = NATURES[natRaw] ? natRaw : 'Hardy';
  const evs = (evPart || '0/0/0/0/0/0').split('/').map((x) => Math.max(0, Math.min(252, Number(x) || 0)));
  while (evs.length < 6) evs.push(0);
  return { nature, evs: evs.slice(0, 6) };
}

export function formatSpreadJa(spreadStr) {
  const { nature, evs } = typeof spreadStr === 'string' ? parseSpread(spreadStr) : spreadStr;
  const natShort = NATURES[nature]?.short || nature;
  // Common 252/252 shorthand like "臆病 CS252"
  const maxIdx = [];
  const otherParts = [];
  for (let i = 0; i < 6; i++) {
    if (evs[i] === 252) maxIdx.push(STAT_KEYS[i]);
    else if (evs[i] >= 8) otherParts.push(`${STAT_KEYS[i]}${evs[i]}`);
  }
  if (maxIdx.length === 2 && otherParts.length === 0) {
    return `${natShort} ${maxIdx.join('')}252`;
  }
  const allNonZero = [];
  for (let i = 0; i < 6; i++) {
    if (evs[i] >= 8) allNonZero.push(`${STAT_KEYS[i]}${evs[i]}`);
  }
  if (!allNonZero.length) return `${natShort} 無振り`;
  return `${natShort} ${allNonZero.join(' ')}`;
}

export function computeStatsLv50(baseStats, evs = [0, 0, 0, 0, 0, 0], ivs = [31, 31, 31, 31, 31, 31], natureKey = 'Hardy', speciesId = '') {
  const nat = NATURES[natureKey] || NATURES.Hardy;
  const out = [0, 0, 0, 0, 0, 0];
  if (speciesId === 'shedinja') {
    out[0] = 1;
  } else {
    out[0] = Math.floor(((baseStats[0] * 2 + ivs[0] + Math.floor(evs[0] / 4)) * 50) / 100) + 60;
  }
  for (let i = 1; i < 6; i++) {
    const raw = Math.floor(((baseStats[i] * 2 + ivs[i] + Math.floor(evs[i] / 4)) * 50) / 100) + 5;
    let mult = 1.0;
    if (nat.plus === i) mult = 1.1;
    else if (nat.minus === i) mult = 0.9;
    out[i] = Math.floor(raw * mult);
  }
  return out;
}

export function applyStage(stat, stage = 0) {
  const st = Math.max(-6, Math.min(6, Number(stage) || 0));
  if (st >= 0) return Math.floor((stat * (2 + st)) / 2);
  return Math.floor((stat * 2) / (2 - st));
}

function getHighestParadoxStatIndex(stats, ranks = [0, 0, 0, 0, 0, 0]) {
  // Protosynthesis / Quark Drive inspects A(1), B(2), C(3), D(4), S(5) after stages
  let bestIdx = 1;
  let bestVal = -1;
  for (let i = 1; i <= 5; i++) {
    const val = applyStage(stats[i], ranks[i]);
    if (val > bestVal) {
      bestVal = val;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function isParadoxBoostActive(fighter, env) {
  const ab = fighter.ability;
  if (ab === 'protosynthesis') {
    return env.weather === 'sun' || fighter.item === 'boosterenergy';
  }
  if (ab === 'quarkdrive') {
    return env.terrain === 'electric' || fighter.item === 'boosterenergy';
  }
  return false;
}

export function computeEffectiveSpeed(fighter, pokeEntry, env = {}) {
  const stats = computeStatsLv50(pokeEntry.bs, fighter.evs, fighter.ivs, fighter.nature, pokeEntry.id);
  let spe = applyStage(stats[5], fighter.ranks?.[5] || 0);
  let mod = 4096;

  if (isParadoxBoostActive(fighter, env)) {
    const bestIdx = getHighestParadoxStatIndex(stats, fighter.ranks);
    if (bestIdx === 5) mod = chainMod(mod, 6144); // 1.5x Speed
  }
  if (fighter.item === 'choicescarf') mod = chainMod(mod, 6144);
  if (fighter.item === 'ironball') mod = chainMod(mod, 2048);

  if (fighter.ability === 'swiftswim' && env.weather === 'rain') mod = chainMod(mod, 8192);
  if (fighter.ability === 'chlorophyll' && env.weather === 'sun') mod = chainMod(mod, 8192);
  if (fighter.ability === 'sandrush' && env.weather === 'sand') mod = chainMod(mod, 8192);
  if (fighter.ability === 'slushrush' && env.weather === 'snow') mod = chainMod(mod, 8192);

  if (fighter.tailwind) mod = chainMod(mod, 8192);

  spe = pokeRound(spe, mod);
  if (fighter.paralyzed && fighter.ability !== 'quickfeet') {
    spe = Math.floor(spe * 0.5);
  }
  return { rawSpe: stats[5], effSpe: spe, allStats: stats };
}

function getTypeEffectiveness(moveType, defTypes, moveId, atkAbility) {
  if (moveType === 'stellar') {
    return 1; // Handled separately against Terastallized targets (2x)
  }
  const scrappy = atkAbility === 'scrappy' || atkAbility === 'mindseye';
  let total = 1;
  for (const dt of defTypes) {
    if (moveId === 'freezedry' && dt === 'water') {
      total *= 2;
      continue;
    }
    let m = TYPE_CHART[moveType]?.[dt] ?? 1;
    if (m === 0 && scrappy && dt === 'ghost' && (moveType === 'normal' || moveType === 'fighting')) {
      m = 1;
    }
    total *= m;
  }
  return total;
}

const TYPE_BOOST_ITEMS = {
  silkscarf: 'normal',
  charcoal: 'fire',
  mysticwater: 'water',
  magnet: 'electric',
  miracleseed: 'grass',
  nevermeltice: 'ice',
  blackbelt: 'fighting',
  poisonbarb: 'poison',
  softsand: 'ground',
  sharpbeak: 'flying',
  twistedspoon: 'psychic',
  silverpowder: 'bug',
  hardstone: 'rock',
  spelltag: 'ghost',
  dragonfang: 'dragon',
  blackglasses: 'dark',
  metalcoat: 'steel',
  fairyfeather: 'fairy',
};

const RESIST_BERRIES = {
  chilanberry: 'normal',
  occaberry: 'fire',
  passhoberry: 'water',
  wacanberry: 'electric',
  rindoberry: 'grass',
  yacheberry: 'ice',
  chopleberry: 'fighting',
  kebiaberry: 'poison',
  shucaberry: 'ground',
  cobaberry: 'flying',
  payapaberry: 'psychic',
  tangaberry: 'bug',
  chartiberry: 'rock',
  kasibberry: 'ghost',
  habanberry: 'dragon',
  colburberry: 'dark',
  babiriberry: 'steel',
  roseliberry: 'fairy',
};

const BOOST_STATUS_MOVES = {
  swordsdance: { label: '攻撃+2 ランク上昇', stat: 1, delta: 2 },
  nastyplot:   { label: '特攻+2 ランク上昇', stat: 3, delta: 2 },
  dragondance: { label: '攻撃+1 / 素早さ+1', stat: 1, delta: 1, stat2: 5, delta2: 1 },
  calmmind:    { label: '特攻+1 / 特防+1', stat: 3, delta: 1, stat2: 4, delta2: 1 },
  bulkup:      { label: '攻撃+1 / 防御+1', stat: 1, delta: 1, stat2: 2, delta2: 1 },
  irondefense: { label: '防御+2 ランク上昇', stat: 2, delta: 2 },
  agility:     { label: '素早さ+2 ランク上昇', stat: 5, delta: 2 },
  quiverdance: { label: '特攻+1 / 特防+1 / 素早さ+1', stat: 3, delta: 1, stat2: 5, delta2: 1 },
};

const OHKO_MOVES = new Set(['fissure', 'sheercold', 'guillotine', 'horndrill']);

function isGrounded(pokeTypes, item, ability) {
  if (pokeTypes.includes('flying')) return false;
  if (ability === 'levitate') return false;
  if (item === 'airballoon') return false;
  return true;
}

function isRemovableItem(item, pokeId) {
  if (!item || item === 'none') return false;
  if (pokeId.startsWith('ogerpon') && item.endsWith('mask')) return false;
  if (pokeId === 'zaciancrowned' && item === 'rustedsword') return false;
  if (pokeId === 'zamazentacrowned' && item === 'rustedshield') return false;
  return true;
}

/**
 * Main Gen 9 Lv.50 Damage Calculator
 */
export function calculateDamage({
  attacker,
  atkDex,
  defender,
  defDex,
  moveId,
  moveData,
  env = {},
}) {
  const atkStats = computeStatsLv50(atkDex.bs, attacker.evs, attacker.ivs, attacker.nature, atkDex.id);
  const defStats = computeStatsLv50(defDex.bs, defender.evs, defender.ivs, defender.nature, defDex.id);
  const defHp = defStats[0];
  const hazardPct = Number(env.hazardPct || 0); // e.g., 0, 0.125 (1/8), 0.25 (1/4)
  const startHp = Math.max(1, defHp - Math.floor(defHp * hazardPct));

  if (!moveData) {
    return makeSpecialResult('技を選択してください', defHp, startHp, 0, 'status');
  }

  // Handle Status Moves
  if (moveData.cat === 'Z' && !OHKO_MOVES.has(moveId)) {
    const boostInfo = BOOST_STATUS_MOVES[moveId];
    const desc = boostInfo ? `変化技（${boostInfo.label}）` : '変化技（ダメージなし）';
    return {
      ...makeSpecialResult(desc, defHp, startHp, 0, 'status'),
      boostInfo: boostInfo || null,
    };
  }

  // Effective defensive types
  const defTeraActive = defender.tera && defender.tera !== 'none' && defender.tera !== 'stellar';
  const defTypes = defTeraActive ? [defender.tera] : defDex.types;

  // Auto weather/terrain note: apply effective weather/terrain including Orichalcum Pulse / Hadron Engine / Drought / Drizzle / Sand Stream / Snow Warning if env is 'auto' or explicit
  const effWeather = env.weather || (
    attacker.ability === 'orichalcumpulse' || attacker.ability === 'drought' ? 'sun' :
    attacker.ability === 'drizzle' ? 'rain' :
    defender.ability === 'orichalcumpulse' || defender.ability === 'drought' ? 'sun' :
    defender.ability === 'drizzle' ? 'rain' :
    defender.ability === 'sandstream' || attacker.ability === 'sandstream' ? 'sand' :
    defender.ability === 'snowwarning' || attacker.ability === 'snowwarning' ? 'snow' : 'none'
  );
  const effTerrain = env.terrain || (
    attacker.ability === 'hadronengine' || attacker.ability === 'electricsurge' ? 'electric' :
    attacker.ability === 'grassysurge' || defender.ability === 'grassysurge' ? 'grassy' :
    attacker.ability === 'psychicsurge' || defender.ability === 'psychicsurge' ? 'psychic' :
    attacker.ability === 'mistysurge' || defender.ability === 'mistysurge' ? 'misty' :
    defender.ability === 'hadronengine' || defender.ability === 'electricsurge' ? 'electric' : 'none'
  );
  const effEnv = { ...env, weather: effWeather, terrain: effTerrain };

  // Handle OHKO moves (じわれ / ぜったいれいど etc.)
  if (OHKO_MOVES.has(moveId)) {
    if (defender.ability === 'sturdy') {
      return makeSpecialResult('無効（特性：がんじょう）', defHp, startHp, 0, 'immune');
    }
    if (moveId === 'fissure' && !isGrounded(defTypes, defender.item, defender.ability)) {
      return makeSpecialResult('無効（浮いている相手）', defHp, startHp, 0, 'immune');
    }
    if (moveId === 'sheercold' && defTypes.includes('ice')) {
      return makeSpecialResult('無効（こおりタイプ）', defHp, startHp, 0, 'immune');
    }
    if ((moveId === 'guillotine' || moveId === 'horndrill') && defTypes.includes('ghost') && attacker.ability !== 'scrappy' && attacker.ability !== 'mindseye') {
      return makeSpecialResult('無効（ゴーストタイプ）', defHp, startHp, 0, 'immune');
    }
    const acc = moveId === 'sheercold' && !atkDex.types.includes('ice') ? 20 : 30;
    return makeSpecialResult(`一撃必殺（命中 ${acc}%）`, defHp, startHp, defHp, 'ohko');
  }

  // Resolve effective Move Type, Category, and Base Power
  let moveType = moveData.type;
  let moveCat = moveData.cat; // 'P' or 'S'
  let bp = moveData.bp;
  let effectiveMoveName = moveData.ja;

  const atkTeraActive = attacker.tera && attacker.tera !== 'none';

  if (moveId === 'terablast' && atkTeraActive) {
    moveType = attacker.tera;
    const stagedA = applyStage(atkStats[1], attacker.ranks?.[1] || 0);
    const stagedC = applyStage(atkStats[3], attacker.ranks?.[3] || 0);
    if (stagedA > stagedC) moveCat = 'P';
    if (attacker.tera === 'stellar') bp = 100;
  } else if (moveId === 'ivycudgel') {
    if (atkDex.id === 'ogerponhearthflame') moveType = 'fire';
    else if (atkDex.id === 'ogerponwellspring') moveType = 'water';
    else if (atkDex.id === 'ogerponcornerstone') moveType = 'rock';
    else moveType = 'grass';
  } else if (moveId === 'ironhead' && atkDex.id === 'zaciancrowned' && attacker.item === 'rustedsword') {
    bp = 100;
    effectiveMoveName = 'きょじゅうざん';
  } else if (moveId === 'ironhead' && atkDex.id === 'zamazentacrowned' && attacker.item === 'rustedshield') {
    bp = 100;
    effectiveMoveName = 'きょじゅうだん';
  } else if (moveId === 'photongeyser') {
    const stagedA = applyStage(atkStats[1], attacker.ranks?.[1] || 0);
    const stagedC = applyStage(atkStats[3], attacker.ranks?.[3] || 0);
    if (stagedA > stagedC) moveCat = 'P';
  }

  // Pixilate / Refrigerate / Aerilate / Galvanize / Liquid Voice
  if (moveType === 'normal') {
    if (attacker.ability === 'pixilate') { moveType = 'fairy'; bp = Math.floor(bp * 1.2); }
    else if (attacker.ability === 'refrigerate') { moveType = 'ice'; bp = Math.floor(bp * 1.2); }
    else if (attacker.ability === 'aerilate') { moveType = 'flying'; bp = Math.floor(bp * 1.2); }
    else if (attacker.ability === 'galvanize') { moveType = 'electric'; bp = Math.floor(bp * 1.2); }
  }
  if (attacker.ability === 'liquidvoice' && moveData.fl?.includes('sound')) {
    moveType = 'water';
  }

  // Ability-based immunities (unless Mold Breaker / Turboblaze / Teravolt / Mycelium Might)
  const ignoresDefAbility = ['moldbreaker', 'turboblaze', 'teravolt'].includes(attacker.ability) ||
    ['sunsteelstrike', 'moongeistbeam', 'photongeyser'].includes(moveId);

  if (!ignoresDefAbility) {
    if (moveType === 'ground' && !isGrounded(defTypes, defender.item, defender.ability)) {
      const reason = defender.ability === 'levitate' ? '特性：ふゆう' : defender.item === 'airballoon' ? '持ち物：ふうせん' : 'ひこうタイプ';
      return makeSpecialResult(`無効（${reason}）`, defHp, startHp, 0, 'immune');
    }
    if (moveType === 'ground' && defender.ability === 'eartheater') return makeSpecialResult('無効（特性：どしょく）', defHp, startHp, 0, 'immune');
    if (moveType === 'fire' && (defender.ability === 'flashfire' || defender.ability === 'wellbakedbody')) return makeSpecialResult('無効（炎無効特性）', defHp, startHp, 0, 'immune');
    if (moveType === 'water' && ['waterabsorb', 'stormdrain', 'dryskin'].includes(defender.ability)) return makeSpecialResult('無効（水無効特性）', defHp, startHp, 0, 'immune');
    if (moveType === 'electric' && ['voltabsorb', 'lightningrod', 'motordrive'].includes(defender.ability)) return makeSpecialResult('無効（電気無効特性）', defHp, startHp, 0, 'immune');
    if (moveType === 'grass' && defender.ability === 'sapsipper') return makeSpecialResult('無効（特性：そうしょく）', defHp, startHp, 0, 'immune');
    if (defender.ability === 'bulletproof' && moveData.fl?.includes('bullet')) return makeSpecialResult('無効（特性：ぼうだん）', defHp, startHp, 0, 'immune');
    if (defender.ability === 'soundproof' && moveData.fl?.includes('sound')) return makeSpecialResult('無効（特性：ぼうおん）', defHp, startHp, 0, 'immune');
  } else if (moveType === 'ground' && (defTypes.includes('flying') || defender.item === 'airballoon')) {
    return makeSpecialResult('無効（浮いている相手）', defHp, startHp, 0, 'immune');
  }

  // Psychic Terrain priority immunity
  if (effEnv.terrain === 'psychic' && (moveData.prio || 0) > 0 && isGrounded(defTypes, defender.item, defender.ability)) {
    return makeSpecialResult('無効（サイコフィールド先制技）', defHp, startHp, 0, 'immune');
  }

  // Type effectiveness
  let typeMult = getTypeEffectiveness(moveType, defTypes, moveId, attacker.ability);
  if (moveType === 'stellar') {
    const defIsTera = defender.tera && defender.tera !== 'none';
    typeMult = defIsTera ? 2 : 1;
  }
  if (typeMult === 0) {
    return makeSpecialResult('効果なし（タイプ相性無効）', defHp, startHp, 0, 'immune');
  }

  // Fixed percentage / fixed HP moves (カタストロフィ / ちきゅうなげ / ナイトヘッド / しおづけ)
  if (['ruination', 'superfang', 'naturesmadness'].includes(moveId)) {
    const dmg = Math.max(1, Math.floor(startHp / 2));
    return buildFixedDamageResult(dmg, defHp, startHp, effectiveMoveName, '現HPの50%固定ダメージ');
  }
  if (moveId === 'seismictoss' || moveId === 'nightshade') {
    return buildFixedDamageResult(50, defHp, startHp, effectiveMoveName, 'レベル分の固定ダメージ (50)');
  }

  // Variable Base Power moves
  if (moveId === 'lowkick' || moveId === 'grassknot') {
    const w = defDex.w || 50;
    bp = w < 10 ? 20 : w < 25 ? 40 : w < 50 ? 60 : w < 100 ? 80 : w < 200 ? 100 : 120;
  } else if (moveId === 'heavyslam' || moveId === 'heatcrash') {
    const ratio = (defDex.w || 50) / Math.max(0.1, atkDex.w || 50);
    bp = ratio <= 0.2 ? 120 : ratio <= 0.25 ? 100 : ratio <= 1 / 3 ? 80 : ratio <= 0.5 ? 60 : 40;
  } else if (moveId === 'acrobatics' && (!attacker.item || attacker.item === 'none')) {
    bp = 110;
  } else if (moveId === 'facade' && attacker.burned) {
    bp = 140;
  } else if ((moveId === 'waterspout' || moveId === 'eruption') && !bp) {
    bp = 150;
  } else if (moveId === 'electroball') {
    const sAtk = computeEffectiveSpeed(attacker, atkDex, effEnv).effSpe;
    const sDef = computeEffectiveSpeed(defender, defDex, effEnv).effSpe;
    const r = sAtk / Math.max(1, sDef);
    bp = r >= 4 ? 150 : r >= 3 ? 120 : r >= 2 ? 80 : r >= 1 ? 60 : 40;
  } else if (moveId === 'gyroball') {
    const sAtk = computeEffectiveSpeed(attacker, atkDex, effEnv).effSpe;
    const sDef = computeEffectiveSpeed(defender, defDex, effEnv).effSpe;
    bp = Math.min(150, Math.floor((25 * sDef) / Math.max(1, sAtk)) + 1);
  } else if (moveId === 'storedpower' || moveId === 'powerTRIP') {
    const posStages = (attacker.ranks || []).reduce((acc, r) => acc + (r > 0 ? r : 0), 0);
    bp = 20 + 20 * posStages;
  }

  if (!bp || bp <= 0) bp = 60;

  // Multi-hit configuration
  let hitBps = [bp];
  let hitLabel = '';
  if (moveId === 'tripleaxel') {
    hitBps = [20, 40, 60];
    hitLabel = '3発合計';
  } else if (moveId === 'populationbomb') {
    hitBps = Array(10).fill(20);
    hitLabel = '10発合計';
  } else if (moveData.mh) {
    const [minH, maxH] = moveData.mh;
    if (minH === maxH) {
      hitBps = Array(minH).fill(bp);
      hitLabel = `${minH}発合計`;
    } else if (attacker.item === 'loadeddice') {
      hitBps = Array(4).fill(bp); // Show 4-hit guaranteed floor, note 4-5 hits
      hitLabel = '4発(ダイス)';
    } else {
      hitBps = Array(3).fill(bp);
      hitLabel = '3発目安';
    }
  }

  const isCrit = Boolean(env.isCrit || moveData.fl?.includes('crit'));

  // Base Power 4096 modifier chain
  let bpMod = 4096;
  if (attacker.ability === 'technician' && bp <= 60) bpMod = chainMod(bpMod, 6144);
  if (attacker.ability === 'ironfist' && moveData.fl?.includes('punch')) bpMod = chainMod(bpMod, 4915);
  if (attacker.ability === 'sharpness' && moveData.fl?.includes('slicing')) bpMod = chainMod(bpMod, 6144);
  if (attacker.ability === 'strongjaw' && moveData.fl?.includes('bite')) bpMod = chainMod(bpMod, 6144);
  if (attacker.ability === 'megalauncher' && moveData.fl?.includes('pulse')) bpMod = chainMod(bpMod, 6144);
  if (attacker.ability === 'toughclaws' && moveData.fl?.includes('contact') && attacker.item !== 'punchingglove') bpMod = chainMod(bpMod, 5325);
  if (attacker.ability === 'sheerforce') bpMod = chainMod(bpMod, 5325);
  if (attacker.ability === 'sandforce' && effEnv.weather === 'sand' && ['rock', 'ground', 'steel'].includes(moveType)) bpMod = chainMod(bpMod, 5325);
  if (attacker.ability === 'supremeoverlord' && (attacker.fallenAllies || 0) > 0) {
    const mult = 4096 + Math.min(5, attacker.fallenAllies) * 410;
    bpMod = chainMod(bpMod, mult);
  }
  if (attacker.ability === 'fairyaura' && moveType === 'fairy') bpMod = chainMod(bpMod, 5448);
  if (attacker.ability === 'darkaura' && moveType === 'dark') bpMod = chainMod(bpMod, 5448);

  if (moveId === 'knockoff' && isRemovableItem(defender.item, defDex.id)) {
    bpMod = chainMod(bpMod, 6144);
  }
  if (effEnv.terrain === 'electric' && moveType === 'electric' && isGrounded(atkDex.types, attacker.item, attacker.ability)) {
    bpMod = chainMod(bpMod, 5325);
  }
  if (effEnv.terrain === 'grassy' && moveType === 'grass' && isGrounded(atkDex.types, attacker.item, attacker.ability)) {
    bpMod = chainMod(bpMod, 5325);
  }
  if (effEnv.terrain === 'psychic' && moveType === 'psychic' && isGrounded(atkDex.types, attacker.item, attacker.ability)) {
    bpMod = chainMod(bpMod, 5325);
  }
  if (effEnv.terrain === 'misty' && moveType === 'dragon' && isGrounded(defTypes, defender.item, defender.ability)) {
    bpMod = chainMod(bpMod, 2048);
  }
  if (effEnv.terrain === 'grassy' && ['earthquake', 'bulldoze'].includes(moveId) && isGrounded(defTypes, defender.item, defender.ability)) {
    bpMod = chainMod(bpMod, 2048);
  }

  // Item BP boosts
  if (attacker.item === 'punchingglove' && moveData.fl?.includes('punch')) bpMod = chainMod(bpMod, 4506);
  if (attacker.item === 'muscleband' && moveCat === 'P') bpMod = chainMod(bpMod, 4505);
  if (attacker.item === 'wiseglasses' && moveCat === 'S') bpMod = chainMod(bpMod, 4505);
  if (TYPE_BOOST_ITEMS[attacker.item] === moveType) bpMod = chainMod(bpMod, 4915);
  if (atkDex.id.startsWith('ogerpon') && attacker.item?.endsWith('mask')) bpMod = chainMod(bpMod, 4915);

  // Offensive & Defensive Stat Selection
  const isPhysical = moveCat === 'P';
  let offStatIdx = isPhysical ? 1 : 3;
  let defStatIdx = isPhysical ? 2 : 4;

  if (moveId === 'bodypress') offStatIdx = 2;
  if (['psyshock', 'psystrike', 'secretsword'].includes(moveId)) defStatIdx = 2;

  const useTargetOff = moveId === 'foulplay';
  const baseOff = useTargetOff ? defStats[1] : atkStats[offStatIdx];
  let offRank = useTargetOff ? (defender.ranks?.[1] || 0) : (attacker.ranks?.[offStatIdx] || 0);
  let defRank = defender.ranks?.[defStatIdx] || 0;

  if (!ignoresDefAbility && defender.ability === 'unaware') offRank = 0;
  if (attacker.ability === 'unaware' || ['sacredsword', 'darkestlariat', 'chipaway'].includes(moveId)) {
    if (defRank > 0 || attacker.ability === 'unaware') defRank = attacker.ability === 'unaware' ? 0 : Math.min(0, defRank);
  }
  if (isCrit) {
    if (offRank < 0) offRank = 0;
    if (defRank > 0) defRank = 0;
  }

  let atkVal = applyStage(baseOff, offRank);
  let defVal = applyStage(defStats[defStatIdx], defRank);

  // Weather stat boosts (Sand SpD 1.5x for Rock, Snow Def 1.5x for Ice)
  if (effEnv.weather === 'sand' && defStatIdx === 4 && defTypes.includes('rock')) {
    defVal = Math.floor(defVal * 1.5);
  }
  if (effEnv.weather === 'snow' && defStatIdx === 2 && defTypes.includes('ice')) {
    defVal = Math.floor(defVal * 1.5);
  }

  // Attack Stat 4096 modifiers
  let atkMod = 4096;
  if (isPhysical && (attacker.ability === 'hugepower' || attacker.ability === 'purepower')) atkMod = chainMod(atkMod, 8192);
  if (isPhysical && attacker.ability === 'orichalcumpulse' && effEnv.weather === 'sun') atkMod = chainMod(atkMod, 5461);
  if (!isPhysical && attacker.ability === 'hadronengine' && effEnv.terrain === 'electric') atkMod = chainMod(atkMod, 5461);
  if (isPhysical && attacker.ability === 'gorillatactics') atkMod = chainMod(atkMod, 6144);
  if (isPhysical && attacker.ability === 'guts' && attacker.burned) atkMod = chainMod(atkMod, 6144);
  if (!ignoresDefAbility && defender.ability === 'thickfat' && (moveType === 'fire' || moveType === 'ice')) atkMod = chainMod(atkMod, 2048);
  if (!ignoresDefAbility && defender.ability === 'purifyingsalt' && moveType === 'ghost') atkMod = chainMod(atkMod, 2048);

  if (isParadoxBoostActive(attacker, effEnv)) {
    const bestIdx = getHighestParadoxStatIndex(atkStats, attacker.ranks);
    if (bestIdx === offStatIdx) atkMod = chainMod(atkMod, 5325); // 1.3x
  }

  // Ruin abilities affecting Attack / SpA
  if (isPhysical && (defender.ability === 'tabletsofruin') && attacker.ability !== 'tabletsofruin') {
    atkMod = chainMod(atkMod, 3072);
  }
  if (!isPhysical && (defender.ability === 'vesselofruin') && attacker.ability !== 'vesselofruin') {
    atkMod = chainMod(atkMod, 3072);
  }

  if (isPhysical && attacker.item === 'choiceband') atkMod = chainMod(atkMod, 6144);
  if (!isPhysical && attacker.item === 'choicespecs') atkMod = chainMod(atkMod, 6144);

  atkVal = Math.max(1, pokeRound(atkVal, atkMod));

  // Defense Stat 4096 modifiers
  let defMod = 4096;
  if (!ignoresDefAbility && defender.ability === 'furcoat' && defStatIdx === 2) defMod = chainMod(defMod, 8192);
  if (!ignoresDefAbility && defender.ability === 'marvelscale' && defStatIdx === 2 && defender.burned) defMod = chainMod(defMod, 6144);

  if (isParadoxBoostActive(defender, effEnv)) {
    const bestIdx = getHighestParadoxStatIndex(defStats, defender.ranks);
    if (bestIdx === defStatIdx) defMod = chainMod(defMod, 5325);
  }

  // Ruin abilities affecting Def / SpD
  if (defStatIdx === 2 && attacker.ability === 'swordofruin' && defender.ability !== 'swordofruin') {
    defMod = chainMod(defMod, 3072);
  }
  if (defStatIdx === 4 && attacker.ability === 'beadsofruin' && defender.ability !== 'beadsofruin') {
    defMod = chainMod(defMod, 3072);
  }

  if (defStatIdx === 4 && defender.item === 'assaultvest') defMod = chainMod(defMod, 6144);
  if (defender.item === 'eviolite') defMod = chainMod(defMod, 6144);

  defVal = Math.max(1, pokeRound(defVal, defMod));

  // STAB Multiplier (4096-scale)
  const origStab = atkDex.types.includes(moveType);
  let stabMod = 4096;
  if (attacker.tera === 'stellar') {
    stabMod = origStab ? 8192 : 4915; // Stellar boosts original STAB to 2.0x, non-STAB to 1.2x (first use)
  } else if (atkTeraActive) {
    const teraMatches = attacker.tera === moveType;
    if (teraMatches && origStab) {
      stabMod = attacker.ability === 'adaptability' ? 9216 : 8192; // 2.0x (2.25x Adaptability)
    } else if (teraMatches || origStab) {
      stabMod = attacker.ability === 'adaptability' && teraMatches ? 8192 : 6144; // 1.5x
    }
  } else if (origStab) {
    stabMod = attacker.ability === 'adaptability' ? 8192 : 6144;
  }

  // Final Damage Modifier Chain
  let finalMod = 4096;
  // Screens (Singles = 0.5x when not Crit and not Infiltrator / Brick Break)
  const ignoresScreens = isCrit || attacker.ability === 'infiltrator' || ['brickbreak', 'psychicfangs', 'ragingbull'].includes(moveId);
  if (!ignoresScreens && env.screen) {
    finalMod = chainMod(finalMod, 2048);
  }
  if ((moveId === 'electrodrift' || moveId === 'collisioncourse') && typeMult > 1) {
    finalMod = chainMod(finalMod, 5461); // 1.3333x on Super Effective
  }
  if (!ignoresDefAbility && (defender.ability === 'multiscale' || defender.ability === 'shadowshield') && hazardPct === 0) {
    finalMod = chainMod(finalMod, 2048);
  }
  if (!ignoresDefAbility && defender.ability === 'terashell' && hazardPct === 0 && typeMult >= 1) {
    typeMult = 0.5;
  }
  if (!ignoresDefAbility && defender.ability === 'icescales' && !isPhysical) {
    finalMod = chainMod(finalMod, 2048);
  }
  if (!ignoresDefAbility && ['filter', 'solidrock', 'prismarmor'].includes(defender.ability) && typeMult > 1) {
    finalMod = chainMod(finalMod, 3072);
  }
  if (attacker.ability === 'tintedlens' && typeMult < 1) {
    finalMod = chainMod(finalMod, 8192);
  }
  if (attacker.item === 'expertbelt' && typeMult > 1) {
    finalMod = chainMod(finalMod, 4915);
  }
  if (attacker.item === 'lifeorb') {
    finalMod = chainMod(finalMod, 5324);
  }
  if (RESIST_BERRIES[defender.item] === moveType && (typeMult > 1 || moveType === 'normal')) {
    finalMod = chainMod(finalMod, 2048);
  }

  // Weather damage multiplier
  let weatherMod = 4096;
  if (effEnv.weather === 'sun' && defender.item !== 'utilityumbrella') {
    if (moveType === 'fire' || moveId === 'hydrosteam') weatherMod = 6144;
    else if (moveType === 'water') weatherMod = 2048;
  } else if (effEnv.weather === 'rain' && defender.item !== 'utilityumbrella') {
    if (moveType === 'water') weatherMod = 6144;
    else if (moveType === 'fire') weatherMod = 2048;
  }

  // Compute 16 rolls across all hits
  const totalRolls = Array(16).fill(0);
  for (const hitBp of hitBps) {
    const effBp = Math.max(1, pokeRound(hitBp, bpMod));
    // Lv.50 base damage: floor(floor(22 * BP * A / D) / 50) + 2
    let baseDmg = Math.floor(Math.floor((22 * effBp * atkVal) / defVal) / 50) + 2;
    baseDmg = pokeRound(baseDmg, weatherMod);
    if (isCrit) baseDmg = pokeRound(baseDmg, 6144);

    for (let i = 0; i < 16; i++) {
      let d = Math.floor((baseDmg * (85 + i)) / 100);
      d = pokeRound(d, stabMod);
      d = Math.floor(d * typeMult);
      if (isPhysical && attacker.burned && attacker.ability !== 'guts' && moveId !== 'facade') {
        d = pokeRound(d, 2048);
      }
      d = Math.max(1, pokeRound(d, finalMod));
      totalRolls[i] += d;
    }
  }

  const minDmg = totalRolls[0];
  const maxDmg = totalRolls[15];
  const minPct = Number(((minDmg / defHp) * 100).toFixed(1));
  const maxPct = Number(((maxDmg / defHp) * 100).toFixed(1));

  // Exact KO Determination (accounting for startHp after hazards, Leftovers / Sitrus Berry on 2HKO)
  const { koText, koTier } = evaluateKo(totalRolls, defHp, startHp, defender.item);

  return {
    kind: 'damage',
    moveName: effectiveMoveName,
    moveType,
    moveCat,
    bp: hitBps.reduce((a, b) => a + b, 0),
    hitLabel,
    typeMult,
    isCrit,
    defHp,
    startHp,
    rolls: totalRolls,
    minDmg,
    maxDmg,
    minPct,
    maxPct,
    remMinHp: Math.max(0, startHp - maxDmg),
    remMaxHp: Math.max(0, startHp - minDmg),
    koText,
    koTier, // 'ko-1' | 'ko-2' | 'ko-safe'
    atkStats,
    defStats,
    effWeather,
    effTerrain,
  };
}

function evaluateKo(rolls, maxHp, startHp, defItem) {
  // 1HKO exact check
  const ohkoCount = rolls.filter((d) => d >= startHp).length;
  if (ohkoCount === 16) return { koText: '確定1発', koTier: 'ko-1', shortKo: '確1' };
  if (ohkoCount > 0) {
    const pct = Number(((ohkoCount / 16) * 100).toFixed(1));
    return { koText: `乱数1発 (${pct}%)`, koTier: 'ko-1', shortKo: `乱1` };
  }

  // Per-turn passive recovery
  const leftoversHeal = defItem === 'leftovers' || defItem === 'blacksludge' ? Math.floor(maxHp / 16) : 0;
  const sitrusHeal = defItem === 'sitrusberry' ? Math.floor(maxHp / 4) : 0;

  // 2HKO exact 16x16 check
  let twoHkoCount = 0;
  for (let i = 0; i < 16; i++) {
    let hp1 = startHp - rolls[i];
    let sitrusUsed = false;
    if (hp1 > 0) {
      if (sitrusHeal > 0 && hp1 <= Math.floor(maxHp / 2)) {
        hp1 = Math.min(maxHp, hp1 + sitrusHeal);
        sitrusUsed = true;
      }
      if (leftoversHeal > 0) hp1 = Math.min(maxHp, hp1 + leftoversHeal);
    }
    for (let j = 0; j < 16; j++) {
      const hp2 = hp1 - rolls[j];
      if (hp2 <= 0) twoHkoCount++;
    }
  }
  if (twoHkoCount === 256) return { koText: '確定2発', koTier: 'ko-2', shortKo: '確2' };
  if (twoHkoCount > 0) {
    const pct = Number(((twoHkoCount / 256) * 100).toFixed(1));
    return { koText: `乱数2発 (${pct}%)`, koTier: 'ko-2', shortKo: '乱2' };
  }

  // 3HKO & 4HKO+ check via min/max simulation with recovery
  const simHits = (dmgVal) => {
    let hp = startHp;
    let sitrusUsed = false;
    for (let h = 1; h <= 9; h++) {
      hp -= dmgVal;
      if (hp <= 0) return h;
      if (!sitrusUsed && sitrusHeal > 0 && hp <= Math.floor(maxHp / 2)) {
        hp = Math.min(maxHp, hp + sitrusHeal);
        sitrusUsed = true;
      }
      if (leftoversHeal > 0) {
        const nextHp = Math.min(maxHp, hp + leftoversHeal);
        if (nextHp >= hp + dmgVal) return 99;
        hp = nextHp;
      }
    }
    return 10;
  };

  const hitsMin = simHits(rolls[15]); // best-case attacker (max roll)
  const hitsMax = simHits(rolls[0]);  // worst-case attacker (min roll)

  if (hitsMax <= 3) return { koText: '確定3発', koTier: 'ko-safe', shortKo: '確3' };
  if (hitsMin <= 3) return { koText: '乱数3発', koTier: 'ko-safe', shortKo: '乱3' };
  if (hitsMax <= 4) return { koText: '確定4発', koTier: 'ko-safe', shortKo: '確4' };
  if (hitsMin <= 4) return { koText: '乱数4発', koTier: 'ko-safe', shortKo: '乱4' };
  return { koText: `確定${Math.min(9, hitsMax)}発以上`, koTier: 'ko-safe', shortKo: `確${Math.min(5, hitsMax)}+` };
}

function buildFixedDamageResult(dmg, defHp, startHp, moveName, note) {
  const pct = Number(((dmg / defHp) * 100).toFixed(1));
  const rolls = Array(16).fill(dmg);
  const { koText, koTier } = evaluateKo(rolls, defHp, startHp, 'none');
  return {
    kind: 'fixed',
    moveName,
    note,
    typeMult: 1,
    defHp,
    startHp,
    rolls,
    minDmg: dmg,
    maxDmg: dmg,
    minPct: pct,
    maxPct: pct,
    remMinHp: Math.max(0, startHp - dmg),
    remMaxHp: Math.max(0, startHp - dmg),
    koText: `${koText}（固定）`,
    koTier,
  };
}

function makeSpecialResult(label, defHp, startHp, dmg, kind) {
  const pct = defHp > 0 ? Number(((dmg / defHp) * 100).toFixed(1)) : 0;
  return {
    kind,
    koText: label,
    koTier: kind === 'ohko' ? 'ko-1' : 'ko-safe',
    defHp,
    startHp,
    minDmg: dmg,
    maxDmg: dmg,
    minPct: pct,
    maxPct: pct,
    remMinHp: Math.max(0, startHp - dmg),
    remMaxHp: Math.max(0, startHp - dmg),
    rolls: Array(16).fill(dmg),
  };
}
