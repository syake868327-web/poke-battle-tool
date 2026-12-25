#!/usr/bin/env node
/**
 * Build authoritative Japanese Pokédex + Move/Ability/Item dictionary + Smogon SV BSS Usage Stats.
 * Zero external npm dependencies (uses Node.js 22 native fetch).
 * Designed to run both locally and monthly via GitHub Actions (.github/workflows/update-stats.yml).
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');

const UA = 'Mozilla/5.0 (compatible; PokeBattleToolStatsBuilder/1.0; +https://github.com/syake868327-web)';

async function fetchText(url, cacheFile = null) {
  if (cacheFile) {
    try {
      return await fs.readFile(cacheFile, 'utf8');
    } catch {}
  }
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const txt = await res.text();
  return txt;
}

async function fetchJson(url, cacheFile = null) {
  const txt = await fetchText(url, cacheFile);
  return JSON.parse(txt);
}

function parseCsv(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (!lines.length) return [];
  const headers = parseCsvLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = parseCsvLine(line);
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = cols[j] ?? '';
    }
    rows.push(obj);
  }
  return rows;
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function toId(str) {
  return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

// Explicit competitive Japanese form names & battle nicknames for fast 2-char search
const FORM_JA_OVERRIDES = {
  calyrexshadow: { ja: 'バドレックス(黒馬)', aliases: ['黒バド', 'こくば', '黒馬バドレックス', 'バド'] },
  calyrexice: { ja: 'バドレックス(白馬)', aliases: ['白バド', 'はくば', '白馬バドレックス'] },
  ogerpon: { ja: 'オーガポン(草)', aliases: ['草ポン', 'みどりのめん', '緑ポン', 'ポン'] },
  ogerponwellspring: { ja: 'オーガポン(水)', aliases: ['水ポン', 'いどみずのめん', '井戸ポン'] },
  ogerponhearthflame: { ja: 'オーガポン(炎)', aliases: ['炎ポン', 'かまどのめん', '竈ポン'] },
  ogerponcornerstone: { ja: 'オーガポン(岩)', aliases: ['岩ポン', 'いしずえのめん', '礎ポン'] },
  urshifu: { ja: 'ウーラオス(一撃)', aliases: ['悪ウーラ', '悪ラオス', 'いちげき', '一撃ウーラオス', 'ラオス'] },
  urshifurapidstrike: { ja: 'ウーラオス(連撃)', aliases: ['水ウーラ', '水ラオス', 'れんげき', '連撃ウーラオス', 'ラオス'] },
  ursalunabloodmoon: { ja: 'ガチグマ(赫月)', aliases: ['暁ガチグマ', 'あかつき', 'ガチグマ暁', '赫月ガチグマ'] },
  ursaluna: { ja: 'ガチグマ(原種)', aliases: ['原種ガチグマ', '通常ガチグマ'] },
  landorustherian: { ja: 'ランドロス(霊獣)', aliases: ['霊獣ランド', 'ランド', 'れいじゅうランドロス'] },
  landorus: { ja: 'ランドロス(化身)', aliases: ['化身ランド', 'けしんランドロス'] },
  thundurustherian: { ja: 'ボルトロス(霊獣)', aliases: ['霊獣ボルト', 'レボルト'] },
  thundurus: { ja: 'ボルトロス(化身)', aliases: ['化身ボルト', '化ボルト'] },
  tornadustherian: { ja: 'トルネロス(霊獣)', aliases: ['霊獣トルネ'] },
  tornadus: { ja: 'トルネロス(化身)', aliases: ['化身トルネ'] },
  enamorustherian: { ja: 'ラブトロス(霊獣)', aliases: ['霊獣ラブトロス'] },
  enamorus: { ja: 'ラブトロス(化身)', aliases: ['化身ラブトロス'] },
  zaciancrowned: { ja: 'ザシアン(剣の王)', aliases: ['ザシアン', 'けんのおう'] },
  zamazentacrowned: { ja: 'ザマゼンタ(盾の王)', aliases: ['ザマゼンタ', 'たてのおう'] },
  necrozmaduskmane: { ja: 'ネクロズマ(日食)', aliases: ['日ネク', '日食ネクロズマ', 'たそがれのたてがみ'] },
  necrozmadawnwings: { ja: 'ネクロズマ(月食)', aliases: ['月ネク', '月食ネクロズマ', 'あかつきのつばさ'] },
  kyuremblack: { ja: 'ブラックキュレム', aliases: ['Bキュレム', '黒キュレム'] },
  kyuremwhite: { ja: 'ホワイトキュレム', aliases: ['Wキュレム', '白キュレム'] },
  giratinaorigin: { ja: 'ギラティナ(オリジン)', aliases: ['オリジンギラティナ'] },
  dialgaorigin: { ja: 'ディアルガ(オリジン)', aliases: ['オリジンディアルガ'] },
  palkiaorigin: { ja: 'パルキア(オリジン)', aliases: ['オリジンパルキア'] },
  rotomwash: { ja: 'ウォッシュロトム', aliases: ['水ロトム', 'ミトム', '洗濯機'] },
  rotomheat: { ja: 'ヒートロトム', aliases: ['炎ロトム', 'ヒトム'] },
  rotommow: { ja: 'カットロトム', aliases: ['草ロトム', 'カトム'] },
  rotomfrost: { ja: 'フロストロトム', aliases: ['氷ロトム', 'フロトム'] },
  rotomfan: { ja: 'スピンロトム', aliases: ['飛ロトム'] },
  taurospaldeaaqua: { ja: 'パルデアケンタロス(水)', aliases: ['水ケンタロス'] },
  taurospaldeablaze: { ja: 'パルデアケンタロス(炎)', aliases: ['炎ケンタロス'] },
  taurospaldeacombat: { ja: 'パルデアケンタロス(闘)', aliases: ['格闘ケンタロス'] },
  indeedeef: { ja: 'イエッサン♀', aliases: ['イエッサンメス'] },
  indeedee: { ja: 'イエッサン♂', aliases: ['イエッサンオス'] },
  basculegionf: { ja: 'イダイトウ♀', aliases: ['イダイトウメス'] },
  basculegion: { ja: 'イダイトウ♂', aliases: ['イダイトウオス'] },
  oinkolognef: { ja: 'パフュートン♀', aliases: [] },
  meowsticf: { ja: 'ニャオニクス♀', aliases: [] },
  palafinhero: { ja: 'イルカマン(マイティ)', aliases: ['マイティイルカマン', 'イルカマン'] },
  terapagosterastal: { ja: 'テラパゴス(テラスタル)', aliases: ['テラパゴス'] },
  terapagosstellar: { ja: 'テラパゴス(ステラ)', aliases: ['ステラテラパゴス'] },
  zygarde10: { ja: 'ジガルデ(10%)', aliases: ['10%ジガルデ'] },
  zygardecomplete: { ja: 'ジガルデ(パーフェクト)', aliases: ['パーフェクトジガルデ'] },
  lycanrocdusk: { ja: 'ルガルガン(たそがれ)', aliases: ['黄昏ルガルガン'] },
  lycanrocmidnight: { ja: 'ルガルガン(まよなか)', aliases: ['真夜中ルガルガン'] },
  toxtricitylowkey: { ja: 'ストリンダー(ロー)', aliases: [] },
  mausholdfour: { ja: 'イッカネズミ', aliases: ['ネズミ'] },
  dudunsparcethreesegment: { ja: 'ノココッチ(みつふし)', aliases: [] },
  sinistchamasterpiece: { ja: 'ヤバソチャ', aliases: [] },
};

// Popular shorthand aliases for top SV meta species
const SPECIES_ALIASES = {
  fluttermane: ['カミ', 'ハバカミ'],
  chienpao: ['パオ', 'パオジ'],
  tinglu: ['ディン'],
  chiyu: ['イーユイ', '魚'],
  wochien: ['チオン'],
  koraidon: ['コライ'],
  miraidon: ['ミライ'],
  dragonite: ['カイリュ'],
  gholdengo: ['サフゴ'],
  dondozo: ['ラッシャ'],
  garganacl: ['キョジ'],
  glimmora: ['フロル'],
  archaludon: ['ブリ', 'ブリジュ'],
  ragingbolt: ['ライコ'],
  gougingfire: ['ホムラ'],
  walkingwake: ['ミナモ'],
  roaringmoon: ['ツキ', 'トドロク'],
  ironbundle: ['ツツミ'],
  ironvaliant: ['ブジン'],
  ironhands: ['カイナ'],
  ironmoth: ['ドクガ'],
  irontreads: ['ワダチ'],
  ironcrown: ['カシラ'],
  ironboulder: ['イワオ'],
  mimikyu: ['ミミ'],
  kingambit: ['ドドゲ', 'ゲザン'],
  annihilape: ['コノヨ'],
  skeledirge: ['ラウド'],
  meowscarada: ['マスカー', 'マスニャ'],
  quaquaval: ['ウェーニ'],
  clodsire: ['ドオー'],
  gliscor: ['グライ'],
  alomomola: ['ママン', 'ママンボウ'],
  grimmsnarl: ['ロンゲ'],
  sneasler: ['オオニュー'],
  kyogre: ['オーガ'],
  groudon: ['グラ'],
  hooh: ['ホウオウ'],
  eternatus: ['ダイナ', 'ムゲン'],
  lunala: ['ルナア'],
  solgaleo: ['ソルガ'],
  terapagos: ['パゴス'],
};

const REGION_PREFIXES = [
  ['hisui', 'ヒスイ', ['H', 'ヒスイ']],
  ['alola', 'アローラ', ['A', 'アローラ']],
  ['galar', 'ガラル', ['G', 'ガラル']],
  ['paldea', 'パルデア', ['P', 'パルデア']],
];

// PokéAPI slug alignment for forms whose Showdown ID differs from PokéAPI pokemon.csv identifier
const POKEAPI_SLUG_MAP = {
  calyrexshadow: 'calyrex-shadow',
  calyrexice: 'calyrex-ice',
  ogerponwellspring: 'ogerpon-wellspring-mask',
  ogerponhearthflame: 'ogerpon-hearthflame-mask',
  ogerponcornerstone: 'ogerpon-cornerstone-mask',
  urshifu: 'urshifu-single-strike',
  urshifurapidstrike: 'urshifu-rapid-strike',
  ursalunabloodmoon: 'ursaluna-bloodmoon',
  landorustherian: 'landorus-therian',
  landorus: 'landorus-incarnate',
  thundurustherian: 'thundurus-therian',
  thundurus: 'thundurus-incarnate',
  tornadustherian: 'tornadus-therian',
  tornadus: 'tornadus-incarnate',
  enamorustherian: 'enamorus-therian',
  enamorus: 'enamorus-incarnate',
  zaciancrowned: 'zacian-crowned',
  zamazentacrowned: 'zamazenta-crowned',
  necrozmaduskmane: 'necrozma-dusk',
  necrozmadawnwings: 'necrozma-dawn',
  kyuremblack: 'kyurem-black',
  kyuremwhite: 'kyurem-white',
  giratinaorigin: 'giratina-origin',
  giratina: 'giratina-altered',
  dialgaorigin: 'dialga-origin',
  palkiaorigin: 'palkia-origin',
  rotomwash: 'rotom-wash',
  rotomheat: 'rotom-heat',
  rotommow: 'rotom-mow',
  rotomfrost: 'rotom-frost',
  rotomfan: 'rotom-fan',
  taurospaldeaaqua: 'tauros-paldea-aqua-breed',
  taurospaldeablaze: 'tauros-paldea-blaze-breed',
  taurospaldeacombat: 'tauros-paldea-combat-breed',
  indeedeef: 'indeedee-female',
  indeedee: 'indeedee-male',
  basculegionf: 'basculegion-female',
  basculegion: 'basculegion-male',
  oinkolognef: 'oinkologne-female',
  oinkologne: 'oinkologne-male',
  meowsticf: 'meowstic-female',
  meowstic: 'meowstic-male',
  palafinhero: 'palafin-hero',
  palafin: 'palafin-zero',
  terapagosterastal: 'terapagos-terastal',
  terapagosstellar: 'terapagos-stellar',
  mimikyu: 'mimikyu-disguised',
  eiscue: 'eiscue-ice',
  morpeko: 'morpeko-full-belly',
  tatsugiri: 'tatsugiri-curly',
  maushold: 'maushold-family-of-four',
  mausholdfour: 'maushold-family-of-four',
  dudunsparce: 'dudunsparce-two-segment',
  basculegion: 'basculegion-male',
  lycanroc: 'lycanroc-midday',
  lycanrocdusk: 'lycanroc-dusk',
  lycanrocmidnight: 'lycanroc-midnight',
  toxtricity: 'toxtricity-amped',
  toxtricitylowkey: 'toxtricity-low-key',
  zygarde: 'zygarde-50',
  zygarde10: 'zygarde-10',
  zygardecomplete: 'zygarde-complete',
  minior: 'minior-red-meteor',
  oricorio: 'oricorio-baile',
  oricoriopompom: 'oricorio-pom-pom',
  oricoriopau: 'oricorio-pau',
  oricoriosensu: 'oricorio-sensu',
  shayminsky: 'shaymin-sky',
  shaymin: 'shaymin-land',
  hoopaunbound: 'hoopa-unbound',
  hoopa: 'hoopa',
  keldeoresolute: 'keldeo-resolute',
  keldeo: 'keldeo-ordinary',
  meloetta: 'meloetta-aria',
  deoxysattack: 'deoxys-attack',
  deoxysdefense: 'deoxys-defense',
  deoxysspeed: 'deoxys-speed',
  deoxys: 'deoxys-normal',
};

function katakanaToHiragana(str) {
  return String(str || '').replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

async function discoverLatestSvBssSources() {
  // Scan Smogon stats index for the latest SV BSS (gen9bss*, excluding champions) months
  const indexHtml = await fetchText('https://www.smogon.com/stats/');
  const months = [...indexHtml.matchAll(/href="(202[4-9]-\d{2})\//g)]
    .map((m) => m[1])
    .sort()
    .reverse();

  console.log(`Found ${months.length} recent Smogon months (newest: ${months[0]})`);

  // Check newest months for SV BSS (gen9bssreg*-1500.json)
  const foundByReg = new Map(); // reg -> [{ month, file, url }]
  for (const month of months.slice(0, 30)) {
    const dirHtml = await fetchText(`https://www.smogon.com/stats/${month}/chaos/`);
    const matches = [...dirHtml.matchAll(/href="(gen9bss[a-z0-9]*-1500\.json)"/g)].map((m) => m[1]);
    for (const file of matches) {
      const reg = file.replace(/-1500\.json$/, '');
      if (!foundByReg.has(reg)) foundByReg.set(reg, []);
      foundByReg.get(reg).push({
        month,
        reg,
        file,
        url: `https://www.smogon.com/stats/${month}/chaos/${file}`,
      });
    }
    if (
      (foundByReg.get('gen9bssregi')?.length || 0) >= 5 &&
      (foundByReg.get('gen9bssregj')?.length || 0) >= 3 &&
      (foundByReg.get('gen9bssregg')?.length || 0) >= 3 &&
      (foundByReg.get('gen9bssregh')?.length || 0) >= 3
    ) {
      break;
    }
  }
  return foundByReg;
}

async function aggregateRegStats(entries, maxMonths = 4, label = '') {
  // Fetch up to maxMonths recent chaos JSONs and merge weighted by battle count so small tail months don't add noise
  const slice = entries.slice(0, maxMonths);
  let totalBattles = 0;
  const merged = new Map();
  const usedMonths = [];

  for (const entry of slice) {
    const json = await fetchJson(entry.url);
    const battles = Number(json?.info?.['number of battles'] || 0);
    if (battles <= 0) continue;
    totalBattles += battles;
    usedMonths.push({ month: entry.month, battles });

    for (const [pokeName, pdata] of Object.entries(json.data || {})) {
      const denom = Object.values(pdata.Abilities || {}).reduce((a, b) => a + b, 0);
      if (denom <= 0) continue;
      const usageRate = Number(pdata.usage || 0);
      const battleShare = usageRate * battles; // weighted presence across battles

      if (!merged.has(pokeName)) {
        merged.set(pokeName, {
          rawCount: 0,
          battleShare: 0,
          moves: new Map(),
          tera: new Map(),
          items: new Map(),
          abilities: new Map(),
          spreads: new Map(),
        });
      }
      const acc = merged.get(pokeName);
      acc.rawCount += Number(pdata['Raw count'] || 0);
      acc.battleShare += battleShare;

      const addWeighted = (targetMap, srcObj) => {
        for (const [k, v] of Object.entries(srcObj || {})) {
          if (!k || k === 'nothing' || k === 'other') continue;
          const pct = v / denom;
          targetMap.set(k, (targetMap.get(k) || 0) + pct * battleShare);
        }
      };

      addWeighted(acc.moves, pdata.Moves);
      addWeighted(acc.tera, pdata['Tera Types']);
      addWeighted(acc.items, pdata.Items);
      addWeighted(acc.abilities, pdata.Abilities);
      addWeighted(acc.spreads, pdata.Spreads);
    }
  }

  // Sort by usage descending
  const sorted = [...merged.entries()]
    .filter(([, v]) => v.rawCount >= 8 && v.battleShare > 0)
    .sort((a, b) => b[1].battleShare - a[1].battleShare);

  const list = [];
  let rank = 1;
  for (const [pokeName, acc] of sorted) {
    const id = toId(pokeName);
    const usagePct = Number(((acc.battleShare / Math.max(1, totalBattles)) * 100).toFixed(2));
    const normList = (m, limit, minPct = 0.2) =>
      [...m.entries()]
        .map(([k, val]) => [k, Number(((val / acc.battleShare) * 100).toFixed(1))])
        .filter(([, pct]) => pct >= minPct)
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit);

    list.push({
      id,
      nameEn: pokeName,
      rank: rank++,
      usage: usagePct,
      rawCount: acc.rawCount,
      moves: normList(acc.moves, 16, 0.4),
      tera: normList(acc.tera, 10, 0.4),
      items: normList(acc.items, 8, 0.5),
      abilities: normList(acc.abilities, 4, 0.1),
      spreads: normList(acc.spreads, 6, 0.8),
    });
  }

  return {
    label,
    totalBattles,
    months: usedMonths,
    updatedAt: new Date().toISOString().slice(0, 10),
    pokemon: list,
  };
}

async function main() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const cacheDir = '/tmp/s';

  console.log('Loading Showdown Pokédex & Moves + PokéAPI Japanese CSVs...');
  const [
    showdownDex,
    showdownMoves,
    pokemonCsv,
    speciesNamesCsv,
    movesCsv,
    moveNamesCsv,
    abilitiesCsv,
    abilityNamesCsv,
    itemsCsv,
    itemNamesCsv,
  ] = await Promise.all([
    fetchJson('https://play.pokemonshowdown.com/data/pokedex.json', path.join(cacheDir, 'pokedex.json')),
    fetchJson('https://play.pokemonshowdown.com/data/moves.json', path.join(cacheDir, 'moves.json')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon.csv', path.join(cacheDir, 'pokemon.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv', path.join(cacheDir, 'pokemon_species_names.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/moves.csv', path.join(cacheDir, 'moves.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/move_names.csv', path.join(cacheDir, 'move_names.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/abilities.csv', path.join(cacheDir, 'abilities.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/ability_names.csv', path.join(cacheDir, 'ability_names.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/items.csv', path.join(cacheDir, 'items.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/item_names.csv', path.join(cacheDir, 'item_names.csv')),
  ]);

  // Build Japanese name lookup tables (prefer local_language_id === '11' kanji/official or '1' kana; for Pokémon/moves/abilities/items '1' is official game kana/kanji, '11' has kanji where applicable - actually in Pokémon games Japanese Pokémon/Move/Ability/Item names are local_language_id=1!)
  const speciesJaByNum = new Map();
  for (const r of parseCsv(speciesNamesCsv)) {
    if (r.local_language_id === '1') {
      speciesJaByNum.set(Number(r.pokemon_species_id), r.name);
    }
  }

  const pokeApiBySlug = new Map();
  const pokeApiByIdClean = new Map();
  const pokeApiDefaultBySpecies = new Map();
  for (const r of parseCsv(pokemonCsv)) {
    const pid = Number(r.id);
    const sid = Number(r.species_id);
    pokeApiBySlug.set(r.identifier, pid);
    pokeApiByIdClean.set(toId(r.identifier), pid);
    if (r.is_default === '1') pokeApiDefaultBySpecies.set(sid, pid);
  }

  const moveNumToJa = new Map();
  for (const r of parseCsv(moveNamesCsv)) {
    if (r.local_language_id === '1') moveNumToJa.set(Number(r.move_id), r.name);
  }
  const moveIdToJa = new Map();
  for (const r of parseCsv(movesCsv)) {
    const ja = moveNumToJa.get(Number(r.id));
    if (ja) moveIdToJa.set(toId(r.identifier), ja);
  }

  const abilNumToJa = new Map();
  for (const r of parseCsv(abilityNamesCsv)) {
    if (r.local_language_id === '1') abilNumToJa.set(Number(r.ability_id), r.name);
  }
  const abilIdToJa = new Map();
  for (const r of parseCsv(abilitiesCsv)) {
    const ja = abilNumToJa.get(Number(r.id));
    if (ja) abilIdToJa.set(toId(r.identifier), ja);
  }

  const itemNumToJa = new Map();
  for (const r of parseCsv(itemNamesCsv)) {
    if (r.local_language_id === '1') itemNumToJa.set(Number(r.item_id), r.name);
  }
  const itemIdToJa = new Map();
  for (const r of parseCsv(itemsCsv)) {
    const ja = itemNumToJa.get(Number(r.id));
    if (ja) itemIdToJa.set(toId(r.identifier), ja);
  }
  // Extra item aliases where Showdown slug differs slightly from PokéAPI slug
  const EXTRA_ITEM_JA = {
    heavyboots: 'あつぞこブーツ',
    heavydutyboots: 'あつぞこブーツ',
    assaultvest: 'とつげきチョッキ',
    boosterenergy: 'ブーストエナジー',
    clearamulet: 'クリアチャーム',
    covertcloak: 'おんみつマント',
    loadeddice: 'いかさまダイス',
    punchingglove: 'パンチグローブ',
    mirrorherb: 'ものまねハーブ',
    abilityshield: 'とくせいガード',
    hearthflamemask: 'かまどのめん',
    wellspringmask: 'いどみずのめん',
    cornerstonemask: 'いしずえのめん',
    rustedshield: 'くちたたて',
    rustedsword: 'くちたけん',
    weaknesspolicy: 'じゃくてんほけん',
    safetygoggles: 'ぼうじんゴーグル',
    utilityumbrella: 'ばんのうがさ',
    throatspray: 'のどスプレー',
    ejectpack: 'だっしゅつパック',
    ejectbutton: 'だっしゅつボタン',
    redcard: 'レッドカード',
    blunderpolicy: 'からぶりほけん',
    roomservice: 'ルームサービス',
    protectivepads: 'ぼうごパット',
    terrainextender: 'グランドコート',
    electricseed: 'エレキシード',
    grassyseed: 'グラスシード',
    mistyseed: 'ミストシード',
    psychicseed: 'サイコシード',
    blackglasses: 'くろいメガネ',
    nevermeltice: 'とけないこおり',
    twistedspoon: 'まがるスプーン',
    silverpowder: 'ぎんのこな',
  };
  for (const [k, v] of Object.entries(EXTRA_ITEM_JA)) {
    if (!itemIdToJa.has(k)) itemIdToJa.set(k, v);
  }

  console.log('Discovering latest Smogon SV BSS stats...');
  const foundByReg = await discoverLatestSvBssSources();

  const regConfigs = [
    { key: 'regi', smogon: 'gen9bssregi', label: 'SV シングル レギュI（禁伝2体・現行）', months: 5 },
    { key: 'regj', smogon: 'gen9bssregj', label: 'SV シングル レギュJ（幻解禁）', months: 3 },
    { key: 'regg', smogon: 'gen9bssregg', label: 'SV シングル レギュG（禁伝1体）', months: 3 },
    { key: 'regh', smogon: 'gen9bssregh', label: 'SV シングル レギュH（一般枠のみ）', months: 3 },
  ];
  const knownSmogon = new Set(regConfigs.map((r) => r.smogon));
  for (const [smogonKey, entries] of foundByReg.entries()) {
    if (!knownSmogon.has(smogonKey) && entries.length > 0 && entries[0].month >= '2026-07') {
      const shortKey = smogonKey.replace(/^gen9bss/, '') || smogonKey;
      regConfigs.unshift({
        key: shortKey,
        smogon: smogonKey,
        label: `SV シングル ${shortKey.toUpperCase()}（最新）`,
        months: 3,
      });
    }
  }

  const statsOutputs = {};
  const allStatPokeIds = new Set();
  const allStatMoveIds = new Set();
  const allStatItemIds = new Set();
  const allStatAbilIds = new Set();

  for (const cfg of regConfigs) {
    const entries = foundByReg.get(cfg.smogon);
    if (!entries?.length) {
      console.warn(`Warning: no entries found for ${cfg.smogon}`);
      continue;
    }
    console.log(`Aggregating ${cfg.smogon} from ${entries.slice(0, cfg.months).map((e) => e.month).join(', ')}...`);
    const agg = await aggregateRegStats(entries, cfg.months, cfg.label);
    agg.regKey = cfg.key;
    agg.smogonFormat = cfg.smogon;
    statsOutputs[cfg.key] = agg;

    for (const p of agg.pokemon) {
      allStatPokeIds.add(p.id);
      for (const [m] of p.moves) allStatMoveIds.add(m);
      for (const [it] of p.items) allStatItemIds.add(it);
      for (const [ab] of p.abilities) allStatAbilIds.add(ab);
    }
  }

  // Build Pokédex entries: include all Pokémon appearing in any SV BSS regulation PLUS all standard Gen 1-9 non-CAP/non-Mega/non-Gmax playable entries with num 1..1025
  const dexPokemon = {};
  for (const [id, entry] of Object.entries(showdownDex)) {
    if (!entry.num || entry.num < 1 || entry.num > 1025) continue;
    if (entry.isNonstandard && !allStatPokeIds.has(id)) {
      // Skip Past-only Megas / Gmax / Pokestar / CAP unless present in SV BSS stats
      continue;
    }
    if (
      (entry.forme && /^(Mega|Mega-X|Mega-Y|Gmax|Primal|Totem|Starter|Cosplay|Rock-Star|Belle|Pop-Star|PhD|Libre|Spiky-eared|Busted|Gulping|Gorging|Noice|Hangry|Sunny|Rainy|Snowy|Zen|Pirouette|Ash|Eternal)$/i.test(entry.forme)) &&
      !allStatPokeIds.has(id)
    ) {
      continue;
    }
    // Keep all stats Pokémon + base forms + notable regional/SV forms
    const keepByDefault =
      allStatPokeIds.has(id) ||
      !entry.forme ||
      FORM_JA_OVERRIDES[id] ||
      /^(Hisui|Alola|Galar|Paldea)/i.test(entry.forme || '');
    if (!keepByDefault) continue;

    const baseJa = speciesJaByNum.get(entry.num) || entry.name;
    let ja = baseJa;
    const aliases = new Set(SPECIES_ALIASES[id] || []);

    if (FORM_JA_OVERRIDES[id]) {
      ja = FORM_JA_OVERRIDES[id].ja;
      for (const a of FORM_JA_OVERRIDES[id].aliases) aliases.add(a);
    } else if (entry.forme) {
      const fLow = entry.forme.toLowerCase();
      let matchedRegion = false;
      for (const [prefix, jaRegion, regShort] of REGION_PREFIXES) {
        if (fLow.startsWith(prefix)) {
          ja = `${jaRegion}${baseJa}`;
          aliases.add(`${regShort[0]}${baseJa}`);
          matchedRegion = true;
          break;
        }
      }
      if (!matchedRegion) {
        ja = `${baseJa}(${entry.forme})`;
      }
    }

    // Resolve sprite ID from PokéAPI pokemon.csv
    const slugCandidate = POKEAPI_SLUG_MAP[id] || toId(entry.name);
    const spriteId =
      pokeApiBySlug.get(slugCandidate) ||
      pokeApiByIdClean.get(toId(slugCandidate)) ||
      pokeApiByIdClean.get(id) ||
      pokeApiDefaultBySpecies.get(entry.num) ||
      entry.num;

    // Collect abilities
    const abils = [];
    for (const k of ['0', '1', 'H', 'S']) {
      if (entry.abilities?.[k]) {
        const aid = toId(entry.abilities[k]);
        if (!abils.includes(aid)) abils.push(aid);
        allStatAbilIds.add(aid);
      }
    }

    const bs = entry.baseStats;
    dexPokemon[id] = {
      id,
      num: entry.num,
      ja,
      hira: katakanaToHiragana(ja),
      en: entry.name,
      aliases: [...aliases],
      types: entry.types.map((t) => t.toLowerCase()),
      bs: [bs.hp, bs.atk, bs.def, bs.spa, bs.spd, bs.spe],
      w: entry.weightkg || 10,
      abilities: abils,
      sprite: spriteId,
    };
  }

  // Build Moves dictionary (all Gen 9 playable moves + any stat moves)
  const dexMoves = {};
  for (const [id, mv] of Object.entries(showdownMoves)) {
    if (mv.isNonstandard && !allStatMoveIds.has(id)) continue;
    if (mv.isZ || mv.isMax) continue;
    const ja = moveIdToJa.get(id) || mv.name;
    const flags = [];
    if (mv.flags?.contact) flags.push('contact');
    if (mv.flags?.punch) flags.push('punch');
    if (mv.flags?.bite) flags.push('bite');
    if (mv.flags?.slicing) flags.push('slicing');
    if (mv.flags?.pulse) flags.push('pulse');
    if (mv.flags?.bullet) flags.push('bullet');
    if (mv.flags?.sound) flags.push('sound');
    if (mv.flags?.wind) flags.push('wind');
    if (mv.willCrit) flags.push('crit');

    let multihit = null;
    if (Array.isArray(mv.multihit)) multihit = mv.multihit;
    else if (typeof mv.multihit === 'number') multihit = [mv.multihit, mv.multihit];

    dexMoves[id] = {
      ja,
      hira: katakanaToHiragana(ja),
      en: mv.name,
      type: (mv.type || 'Normal').toLowerCase(),
      cat: mv.category === 'Physical' ? 'P' : mv.category === 'Special' ? 'S' : 'Z',
      bp: mv.basePower || 0,
      acc: mv.accuracy === true ? 101 : mv.accuracy || 0,
      prio: mv.priority || 0,
      ...(multihit ? { mh: multihit } : {}),
      ...(flags.length ? { fl: flags } : {}),
      ...(mv.overrideOffensiveStat ? { offStat: mv.overrideOffensiveStat } : {}),
      ...(mv.overrideDefensiveStat ? { defStat: mv.overrideDefensiveStat } : {}),
      ...(mv.overrideOffensivePokemon ? { offPoke: mv.overrideOffensivePokemon } : {}),
    };
  }

  // Build Abilities & Items Japanese lookup maps (include all known competitive items & abilities)
  const dexAbilities = {};
  for (const [aid, ja] of abilIdToJa.entries()) {
    dexAbilities[aid] = ja;
  }

  const dexItems = {};
  for (const [iid, ja] of itemIdToJa.entries()) {
    dexItems[iid] = ja;
  }

  // Verify coverage on primary stats (regi)
  const primary = statsOutputs.regi;
  let missingPoke = 0;
  let missingMove = 0;
  let missingItem = 0;
  let missingAbil = 0;
  for (const p of primary.pokemon) {
    if (!dexPokemon[p.id]) {
      console.warn('Missing Pokemon in dex:', p.id, p.nameEn);
      missingPoke++;
    }
    for (const [m] of p.moves) {
      if (!dexMoves[m]) {
        console.warn('Missing Move in dex:', m);
        missingMove++;
      }
    }
    for (const [it] of p.items) {
      if (!dexItems[it]) {
        console.warn('Missing Item JA:', it);
        missingItem++;
      }
    }
    for (const [ab] of p.abilities) {
      if (!dexAbilities[ab]) {
        console.warn('Missing Ability JA:', ab);
        missingAbil++;
      }
    }
  }

  const dexPayload = {
    generatedAt: new Date().toISOString(),
    regulations: Object.values(statsOutputs).map((s) => ({
      key: s.regKey,
      label: s.label,
      smogonFormat: s.smogonFormat,
      totalBattles: s.totalBattles,
      months: s.months,
      updatedAt: s.updatedAt,
    })),
    pokemon: dexPokemon,
    moves: dexMoves,
    abilities: dexAbilities,
    items: dexItems,
  };

  await fs.writeFile(path.join(DATA_DIR, 'dex.json'), JSON.stringify(dexPayload));
  for (const [key, statObj] of Object.entries(statsOutputs)) {
    await fs.writeFile(path.join(DATA_DIR, `stats-${key}.json`), JSON.stringify(statObj));
  }

  console.log(
    `Done! Pokemon=${Object.keys(dexPokemon).length}, Moves=${Object.keys(dexMoves).length}, Missing=[P:${missingPoke}, M:${missingMove}, I:${missingItem}, A:${missingAbil}]`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
