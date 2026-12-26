#!/usr/bin/env node
/**
 * Build Complete National Dex (All 1,025 Species + All Competitive/Battle Forms)
 * + Full Move/Ability/Item Japanese Dictionary
 * + Latest SV Ranked Singles (Smogon BSS) Usage Statistics ONLY.
 * Zero external npm dependencies (Node.js 22 native fetch).
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');

const UA = 'Mozilla/5.0 (compatible; PokeBattleToolStatsBuilder/2.0; +https://github.com/syake868327-web)';

async function fetchText(url, cacheFile = null) {
  if (cacheFile) {
    try {
      return await fs.readFile(cacheFile, 'utf8');
    } catch {}
  }
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.text();
}

async function fetchJson(url, cacheFile = null) {
  return JSON.parse(await fetchText(url, cacheFile));
}

function parseCsv(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (!lines.length) return [];
  const headers = parseCsvLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const cols = parseCsvLine(lines[i]);
    const obj = {};
    for (let j = 0; j < headers.length; j++) obj[headers[j]] = cols[j] ?? '';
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
      } else cur += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

function toId(str) {
  return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function katakanaToHiragana(str) {
  return String(str || '').replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

// Non-playable / cosmetic duplicate formes to exclude so search stays crisp while keeping 100% of distinct species & battle forms
const SKIP_COSMETIC_FORMES = new Set([
  'Totem', 'Alola-Totem', 'Busted-Totem', 'Gmax', 'Low-Key-Gmax', 'Rapid-Strike-Gmax',
  'Cosplay', 'Rock-Star', 'Belle', 'Pop-Star', 'PhD', 'Libre', 'Spiky-eared',
  'Starter', 'Partner', 'Original', 'Hoenn', 'Sinnoh', 'Unova', 'Kalos', 'World',
  'Pokeball', 'Fancy', 'Antique', 'Artisan', 'Masterpiece', 'Dada', 'Eternamax',
  'Teal-Tera', 'Wellspring-Tera', 'Hearthflame-Tera', 'Cornerstone-Tera',
  'Busted', 'Gulping', 'Gorging', 'Roaming',
  'Curly-Mega', 'Droopy-Mega', 'Stretchy-Mega', 'F-Mega', 'M-Mega', 'Original-Mega', 'Mega-Z',
]);

const TYPE_FORM_JA = {
  Bug: 'むし', Dark: 'あく', Dragon: 'ドラゴン', Electric: 'でんき', Fairy: 'フェアリー',
  Fighting: 'かくとう', Fire: 'ほのお', Flying: 'ひこう', Ghost: 'ゴースト', Grass: 'くさ',
  Ground: 'じめん', Ice: 'こおり', Poison: 'どく', Psychic: 'エスパー', Rock: 'いわ',
  Steel: 'はがね', Water: 'みず',
};

const FORME_SUFFIX_JA = {
  '10%': '10%',
  'Complete': 'パーフェクト',
  'Attack': 'アタック',
  'Defense': 'ディフェンス',
  'Speed': 'スピード',
  'Origin': 'オリジン',
  'Sky': 'スカイ',
  'Therian': '霊獣',
  'Black': 'ブラック',
  'White': 'ホワイト',
  'Resolute': 'かくご',
  'Pirouette': 'ステップ',
  'Ash': 'サトシ',
  'Bond': 'きずな',
  'Blade': 'ブレード',
  'Small': '小',
  'Large': '大',
  'Super': '特大',
  'Unbound': 'ときはなたれし',
  'Pom-Pom': 'ぱちぱち',
  "Pa'u": 'ふらふら',
  'Sensu': 'まいまい',
  'Midnight': 'まよなか',
  'Dusk': 'たそがれ',
  'School': 'むれたすがた',
  'Meteor': 'りゅうせい',
  'Dusk-Mane': '日食',
  'Dawn-Wings': '月食',
  'Ultra': 'ウルトラ',
  'Low-Key': 'ロー',
  'Noice': 'ナイス',
  'Hangry': 'はらぺこ',
  'Crowned': '王',
  'Rapid-Strike': '連撃',
  'Ice': '白馬',
  'Shadow': '黒馬',
  'White-Striped': 'しろすじ',
  'Blue-Striped': 'あおすじ',
  'Bloodmoon': '赫月',
  'Hero': 'マイティ',
  'Droopy': 'たれた',
  'Stretchy': 'のびた',
  'Three-Segment': 'みつふし',
  'Four': '4ひき',
  'Wellspring': '水',
  'Hearthflame': '炎',
  'Cornerstone': '岩',
  'Terastal': 'テラスタル',
  'Stellar': 'ステラ',
  'Sunny': 'たいよう',
  'Rainy': 'あまみず',
  'Snowy': 'ゆきぐも',
  'Sunshine': 'ポジ',
  'Zen': 'ダルマ',
  'Galar-Zen': 'ガラルダルマ',
  'Sandy': 'すなち',
  'Trash': 'ゴミ',
  'Burn': 'ブレイズ',
  'Chill': 'フリーズ',
  'Douse': 'アクア',
  'Shock': 'イナズマ',
  'Eternal': 'えいえん',
  'Blue': 'ブルー',
  'Yellow': 'イエロー',
  'F': '♀',
};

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
  necrozmaduskmane: { ja: 'ネクロズマ(日食)', aliases: ['日ネク', '日食ネクロズマ'] },
  necrozmadawnwings: { ja: 'ネクロズマ(月食)', aliases: ['月ネク', '月食ネクロズマ'] },
  necrozmaultra: { ja: 'ウルトラネクロズマ', aliases: ['ウルネク'] },
  kyuremblack: { ja: 'ブラックキュレム', aliases: ['Bキュレム', '黒キュレム'] },
  kyuremwhite: { ja: 'ホワイトキュレム', aliases: ['Wキュレム', '白キュレム'] },
  rotomwash: { ja: 'ウォッシュロトム', aliases: ['水ロトム', 'ミトム'] },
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
  palafinhero: { ja: 'イルカマン(マイティ)', aliases: ['マイティイルカマン'] },
  terapagosterastal: { ja: 'テラパゴス(テラスタル)', aliases: [] },
  terapagosstellar: { ja: 'テラパゴス(ステラ)', aliases: [] },
};

const SPECIES_ALIASES = {
  fluttermane: ['カミ', 'ハバカミ'],
  chienpao: ['パオ', 'パオジ'],
  tinglu: ['ディン'],
  chiyu: ['イーユイ'],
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
  alomomola: ['ママン'],
  grimmsnarl: ['ロンゲ'],
  sneasler: ['オオニュー'],
  kyogre: ['オーガ'],
  groudon: ['グラ'],
  eternatus: ['ダイナ', 'ムゲン'],
  ferrothorn: ['ナット'],
  tapukoko: ['コケコ'],
  tapulele: ['テテフ'],
  tapufini: ['レヒレ'],
  tapubulu: ['ブルル'],
  aegislash: ['ガルド'],
  celesteela: ['カグヤ'],
  kartana: ['ツルギ'],
  dracovish: ['ノラゴン'],
  cinderace: ['エース'],
  rillaboom: ['ゴリラ'],
  dragapult: ['ドラパ'],
  garchomp: ['ガブ'],
  gyarados: ['ギャラ'],
  tyranitar: ['バンギ'],
  metagross: ['グロス'],
  salamence: ['マンダ'],
  volcarona: ['ガモス'],
  hydreigon: ['サザン'],
  excadrill: ['ドリュ'],
  hippowdon: ['カバ'],
  corviknight: ['アマガ'],
  toxapex: ['ドヒド'],
  porygon2: ['ポリ2'],
  porygonz: ['ポリZ'],
};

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
  necrozmaultra: 'necrozma-ultra',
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
  eiscuenoice: 'eiscue-noice',
  morpeko: 'morpeko-full-belly',
  morpekohangry: 'morpeko-hangry',
  tatsugiri: 'tatsugiri-curly',
  maushold: 'maushold-family-of-four',
  mausholdfour: 'maushold-family-of-four',
  dudunsparce: 'dudunsparce-two-segment',
  dudunsparcethreesegment: 'dudunsparce-three-segment',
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
  keldeoresolute: 'keldeo-resolute',
  keldeo: 'keldeo-ordinary',
  meloetta: 'meloetta-aria',
  meloettapirouette: 'meloetta-pirouette',
  deoxysattack: 'deoxys-attack',
  deoxysdefense: 'deoxys-defense',
  deoxysspeed: 'deoxys-speed',
  deoxys: 'deoxys-normal',
  aegislash: 'aegislash-shield',
  aegislashblade: 'aegislash-blade',
  wishiwashi: 'wishiwashi-solo',
  wishiwashischool: 'wishiwashi-school',
  darmanitan: 'darmanitan-standard',
  darmanitanzen: 'darmanitan-zen',
  darmanitangalar: 'darmanitan-galar-standard',
  darmanitangalarzen: 'darmanitan-galar-zen',
  wormadam: 'wormadam-plant',
  wormadamsandy: 'wormadam-sandy',
  wormadamtrash: 'wormadam-trash',
  gourgeist: 'gourgeist-average',
  gourgeistsmall: 'gourgeist-small',
  gourgeistlarge: 'gourgeist-large',
  gourgeistsuper: 'gourgeist-super',
  pumpkaboo: 'pumpkaboo-average',
  pumpkaboosmall: 'pumpkaboo-small',
  pumpkaboolarge: 'pumpkaboo-large',
  pumpkaboosuper: 'pumpkaboo-super',
};

function buildJapaneseFormName(id, entry, baseJa) {
  const aliases = new Set(SPECIES_ALIASES[id] || []);
  if (FORM_JA_OVERRIDES[id]) {
    for (const a of FORM_JA_OVERRIDES[id].aliases) aliases.add(a);
    return { ja: FORM_JA_OVERRIDES[id].ja, aliases: [...aliases] };
  }
  const f = entry.forme;
  if (!f) return { ja: baseJa, aliases: [...aliases] };

  if (f === 'Mega') {
    aliases.add(`M${baseJa}`);
    return { ja: `メガ${baseJa}`, aliases: [...aliases] };
  }
  if (f === 'Mega-X') {
    aliases.add(`M${baseJa}X`);
    return { ja: `メガ${baseJa}X`, aliases: [...aliases] };
  }
  if (f === 'Mega-Y') {
    aliases.add(`M${baseJa}Y`);
    return { ja: `メガ${baseJa}Y`, aliases: [...aliases] };
  }
  if (f === 'Primal') {
    return { ja: `ゲンシ${baseJa}`, aliases: [...aliases] };
  }
  if (f === 'Alola') {
    aliases.add(`A${baseJa}`);
    return { ja: `アローラ${baseJa}`, aliases: [...aliases] };
  }
  if (f === 'Galar') {
    aliases.add(`G${baseJa}`);
    return { ja: `ガラル${baseJa}`, aliases: [...aliases] };
  }
  if (f === 'Hisui') {
    aliases.add(`H${baseJa}`);
    return { ja: `ヒスイ${baseJa}`, aliases: [...aliases] };
  }
  if (f === 'Paldea') {
    aliases.add(`P${baseJa}`);
    return { ja: `パルデア${baseJa}`, aliases: [...aliases] };
  }

  if (TYPE_FORM_JA[f]) {
    return { ja: `${baseJa}(${TYPE_FORM_JA[f]})`, aliases: [...aliases] };
  }
  if (FORME_SUFFIX_JA[f]) {
    if (f === 'F') return { ja: `${baseJa}♀`, aliases: [...aliases] };
    return { ja: `${baseJa}(${FORME_SUFFIX_JA[f]})`, aliases: [...aliases] };
  }

  return { ja: `${baseJa}(${f})`, aliases: [...aliases] };
}

async function discoverLatestSingleSvRegulation() {
  const indexHtml = await fetchText('https://www.smogon.com/stats/');
  const months = [...indexHtml.matchAll(/href="(202[4-9]-\d{2})\//g)]
    .map((m) => m[1])
    .sort()
    .reverse();

  let latestReg = null;
  const entries = [];

  for (const month of months.slice(0, 24)) {
    const dirHtml = await fetchText(`https://www.smogon.com/stats/${month}/chaos/`);
    const matches = [...dirHtml.matchAll(/href="(gen9bss[a-z0-9]*-1500\.json)"/g)]
      .map((m) => m[1])
      .sort();
    if (!matches.length) continue;

    if (!latestReg) {
      // Pick the latest SV BSS regulation found in the newest available SV month
      latestReg = matches[matches.length - 1].replace(/-1500\.json$/, '');
    }
    if (matches.includes(`${latestReg}-1500.json`)) {
      entries.push({
        month,
        reg: latestReg,
        url: `https://www.smogon.com/stats/${month}/chaos/${latestReg}-1500.json`,
      });
    }
    if (entries.length >= 5) break;
  }

  if (!latestReg || !entries.length) {
    throw new Error('Could not find any SV BSS stats on Smogon');
  }
  return { latestReg, entries };
}

async function aggregateLatestStats(latestReg, entries) {
  let totalBattles = 0;
  const merged = new Map();
  const usedMonths = [];

  for (const entry of entries) {
    const json = await fetchJson(entry.url);
    const battles = Number(json?.info?.['number of battles'] || 0);
    if (battles <= 0) continue;
    totalBattles += battles;
    usedMonths.push({ month: entry.month, battles });

    for (const [pokeName, pdata] of Object.entries(json.data || {})) {
      const denom = Object.values(pdata.Abilities || {}).reduce((a, b) => a + b, 0);
      if (denom <= 0) continue;
      const usageRate = Number(pdata.usage || 0);
      const battleShare = usageRate * battles;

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

  const sorted = [...merged.entries()]
    .filter(([, v]) => v.rawCount >= 5 && v.battleShare > 0)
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

  const regCode = latestReg.replace(/^gen9bss/, '').toUpperCase();
  return {
    label: `SV シングル 最新（${regCode}）`,
    smogonFormat: latestReg,
    totalBattles,
    months: usedMonths,
    updatedAt: new Date().toISOString().slice(0, 10),
    pokemon: list,
  };
}

async function main() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  // Remove obsolete multi-regulation files if present
  for (const oldFile of ['stats-regi.json', 'stats-regj.json', 'stats-regg.json', 'stats-regh.json']) {
    try { await fs.unlink(path.join(DATA_DIR, oldFile)); } catch {}
  }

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

  const speciesJaByNum = new Map();
  for (const r of parseCsv(speciesNamesCsv)) {
    if (r.local_language_id === '1') speciesJaByNum.set(Number(r.pokemon_species_id), r.name);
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
  const EXTRA_ITEM_JA = {
    heavyboots: 'あつぞこブーツ', heavydutyboots: 'あつぞこブーツ', assaultvest: 'とつげきチョッキ',
    boosterenergy: 'ブーストエナジー', clearamulet: 'クリアチャーム', covertcloak: 'おんみつマント',
    loadeddice: 'いかさまダイス', punchingglove: 'パンチグローブ', mirrorherb: 'ものまねハーブ',
    abilityshield: 'とくせいガード', hearthflamemask: 'かまどのめん', wellspringmask: 'いどみずのめん',
    cornerstonemask: 'いしずえのめん', rustedshield: 'くちたたて', rustedsword: 'くちたけん',
    weaknesspolicy: 'じゃくてんほけん', safetygoggles: 'ぼうじんゴーグル', utilityumbrella: 'ばんのうがさ',
    throatspray: 'のどスプレー', ejectpack: 'だっしゅつパック', ejectbutton: 'だっしゅつボタン',
    redcard: 'レッドカード', blunderpolicy: 'からぶりほけん', roomservice: 'ルームサービス',
    protectivepads: 'ぼうごパット', terrainextender: 'グランドコート', electricseed: 'エレキシード',
    grassyseed: 'グラスシード', mistyseed: 'ミストシード', psychicseed: 'サイコシード',
    blackglasses: 'くろいメガネ', nevermeltice: 'とけないこおり', twistedspoon: 'まがるスプーン',
    silverpowder: 'ぎんのこな',
  };
  for (const [k, v] of Object.entries(EXTRA_ITEM_JA)) {
    if (!itemIdToJa.has(k)) itemIdToJa.set(k, v);
  }

  console.log('Fetching latest SV BSS regulation stats...');
  const { latestReg, entries } = await discoverLatestSingleSvRegulation();
  console.log(`Latest SV BSS regulation: ${latestReg} (${entries.map((e) => e.month).join(', ')})`);
  const latestStats = await aggregateLatestStats(latestReg, entries);
  const statPokeIds = new Set(latestStats.pokemon.map((p) => p.id));

  // Build ALL 1,025 National Dex Pokémon + all battle/regional/Mega/form variants
  const dexPokemon = {};
  const coveredSpeciesNums = new Set();

  for (const [id, entry] of Object.entries(showdownDex)) {
    if (!entry.num || entry.num < 1 || entry.num > 1025) continue;
    if (['CAP', 'Pokestar', 'Custom'].includes(entry.isNonstandard)) continue;
    if (entry.forme && SKIP_COSMETIC_FORMES.has(entry.forme) && !statPokeIds.has(id)) continue;

    coveredSpeciesNums.add(entry.num);
    const baseJa = speciesJaByNum.get(entry.num) || entry.name;
    const { ja, aliases } = buildJapaneseFormName(id, entry, baseJa);

    const slugCandidate = POKEAPI_SLUG_MAP[id] || entry.name.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const spriteId =
      pokeApiBySlug.get(slugCandidate) ||
      pokeApiByIdClean.get(toId(slugCandidate)) ||
      pokeApiByIdClean.get(id) ||
      pokeApiDefaultBySpecies.get(entry.num) ||
      entry.num;

    const abils = [];
    for (const k of ['0', '1', 'H', 'S']) {
      if (entry.abilities?.[k]) {
        const aid = toId(entry.abilities[k]);
        if (!abils.includes(aid)) abils.push(aid);
      }
    }

    const bs = entry.baseStats;
    dexPokemon[id] = {
      id,
      num: entry.num,
      ja,
      baseJa,
      hira: katakanaToHiragana(ja),
      en: entry.name,
      ...(aliases.length ? { aliases } : {}),
      types: entry.types.map((t) => t.toLowerCase()),
      bs: [bs.hp, bs.atk, bs.def, bs.spa, bs.spd, bs.spe],
      w: entry.weightkg || 10,
      abilities: abils,
      sprite: spriteId,
    };
  }

  // Build ALL Moves across Gen 1-9 (excluding Z-moves/Max moves)
  const dexMoves = {};
  for (const [id, mv] of Object.entries(showdownMoves)) {
    if (mv.isZ || mv.isMax || mv.isNonstandard === 'CAP' || mv.isNonstandard === 'LGPE') continue;
    const ja = moveIdToJa.get(id) || mv.name;
    const flags = [];
    if (mv.flags?.contact) flags.push('contact');
    if (mv.flags?.punch) flags.push('punch');
    if (mv.flags?.bite) flags.push('bite');
    if (mv.flags?.slicing) flags.push('slicing');
    if (mv.flags?.pulse) flags.push('pulse');
    if (mv.flags?.bullet) flags.push('bullet');
    if (mv.flags?.sound) flags.push('sound');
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
    };
  }

  const dexAbilities = Object.fromEntries(abilIdToJa.entries());
  const dexItems = Object.fromEntries(itemIdToJa.entries());

  const dexPayload = {
    generatedAt: new Date().toISOString(),
    regulation: {
      label: latestStats.label,
      smogonFormat: latestStats.smogonFormat,
      totalBattles: latestStats.totalBattles,
      months: latestStats.months,
      updatedAt: latestStats.updatedAt,
    },
    pokemon: dexPokemon,
    moves: dexMoves,
    abilities: dexAbilities,
    items: dexItems,
  };

  await fs.writeFile(path.join(DATA_DIR, 'dex.json'), JSON.stringify(dexPayload));
  await fs.writeFile(path.join(DATA_DIR, 'stats-latest.json'), JSON.stringify(latestStats));

  console.log(
    `Done! SpeciesCovered=${coveredSpeciesNums.size}/1025, TotalForms=${Object.keys(dexPokemon).length}, Moves=${Object.keys(dexMoves).length}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
