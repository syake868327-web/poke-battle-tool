#!/usr/bin/env node
/**
 * Build Complete National Dex (All 1,025 Species / 1,291 Forms + 851 Moves)
 * + Official Nintendo Switch Pokémon HOME Ranked Battle Singles Usage Data
 *   (Exact same official API data source as https://sv.pokedb.tokyo/)
 * Zero external npm dependencies (Node.js 22 native fetch + vm).
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');

const UA = 'Mozilla/5.0 (Linux; Android 8.0; Pixel 2 Build/OPD3.170816.012) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/83.0.4103.61 Mobile Safari/537.36';

// Official Pokémon HOME internal Type ID -> slug (verified against sv.pokedb.tokyo)
const HOME_TYPE_BY_ID = {
  0: 'normal',
  1: 'fighting',
  2: 'flying',
  3: 'poison',
  4: 'ground',
  5: 'rock',
  6: 'bug',
  7: 'ghost',
  8: 'steel',
  9: 'fire',
  10: 'water',
  11: 'grass',
  12: 'electric',
  13: 'psychic',
  14: 'ice',
  15: 'dragon',
  16: 'dark',
  17: 'fairy',
  99: 'stellar',
};

// Official Pokémon HOME internal Nature ID (0..24) -> English key
const HOME_NATURE_BY_ID = [
  'Hardy', 'Lonely', 'Brave', 'Adamant', 'Naughty',
  'Bold', 'Docile', 'Relaxed', 'Impish', 'Lax',
  'Timid', 'Hasty', 'Serious', 'Jolly', 'Naive',
  'Modest', 'Mild', 'Quiet', 'Bashful', 'Rash',
  'Calm', 'Gentle', 'Sassy', 'Careful', 'Quirky',
];

// Explicit Pokémon HOME (nationalDexNum-formIdx) -> Showdown ID mapping for all 66 SV multi-form species
const HOME_FORM_TO_SHOWDOWN = {
  '26-1': 'raichualola',
  '27-1': 'sandshrewalola',
  '28-1': 'sandslashalola',
  '37-1': 'vulpixalola',
  '38-1': 'ninetalesalola',
  '50-1': 'diglettalola',
  '51-1': 'dugtrioalola',
  '52-1': 'meowthalola',
  '52-2': 'meowthgalar',
  '53-1': 'persianalola',
  '58-1': 'growlithehisui',
  '59-1': 'arcaninehisui',
  '74-1': 'geodudealola',
  '75-1': 'graveleralola',
  '76-1': 'golemalola',
  '79-1': 'slowpokegalar',
  '80-2': 'slowbrogalar',
  '88-1': 'grimeralola',
  '89-1': 'mukalola',
  '100-1': 'voltorbhisui',
  '101-1': 'electrodehisui',
  '103-1': 'exeggutoralola',
  '110-1': 'weezinggalar',
  '128-1': 'taurospaldeacombat',
  '128-2': 'taurospaldeablaze',
  '128-3': 'taurospaldeaaqua',
  '144-1': 'articunogalar',
  '145-1': 'zapdosgalar',
  '146-1': 'moltresgalar',
  '157-1': 'typhlosionhisui',
  '194-1': 'wooperpaldea',
  '199-1': 'slowkinggalar',
  '211-1': 'qwilfishhisui',
  '215-1': 'sneaselhisui',
  '479-1': 'rotomheat',
  '479-2': 'rotomwash',
  '479-3': 'rotomfrost',
  '479-4': 'rotomfan',
  '479-5': 'rotommow',
  '483-1': 'dialgaorigin',
  '484-1': 'palkiaorigin',
  '487-1': 'giratinaorigin',
  '503-1': 'samurotthisui',
  '549-1': 'lilliganthisui',
  '550-1': 'basculinbluestriped',
  '550-2': 'basculinwhitestriped',
  '570-1': 'zoruahisui',
  '571-1': 'zoroarkhisui',
  '628-1': 'braviaryhisui',
  '641-1': 'tornadustherian',
  '642-1': 'thundurustherian',
  '645-1': 'landorustherian',
  '646-1': 'kyuremwhite',
  '646-2': 'kyuremblack',
  '666-18': 'vivillon',
  '678-1': 'meowsticf',
  '705-1': 'sliggoohisui',
  '706-1': 'goodrahisui',
  '713-1': 'avalugghisui',
  '724-1': 'decidueyehisui',
  '741-1': 'oricoriopompom',
  '741-2': 'oricoriopau',
  '741-3': 'oricoriosensu',
  '745-1': 'lycanrocmidnight',
  '745-2': 'lycanrocdusk',
  '774-7': 'minior',
  '800-1': 'necrozmaduskmane',
  '800-2': 'necrozmadawnwings',
  '849-1': 'toxtricitylowkey',
  '876-1': 'indeedeef',
  '892-1': 'urshifurapidstrike',
  '898-1': 'calyrexice',
  '898-2': 'calyrexshadow',
  '901-1': 'ursalunabloodmoon',
  '902-1': 'basculegionf',
  '905-1': 'enamorustherian',
  '916-1': 'oinkolognef',
  '931-1': 'squawkabillyblue',
  '931-2': 'squawkabillyyellow',
  '931-3': 'squawkabillywhite',
  '978-1': 'tatsugiridroopy',
  '978-2': 'tatsugiristretchy',
  '999-1': 'gimmighoul',
};

async function fetchText(url, cacheFile = null, extraHeaders = {}) {
  if (cacheFile) {
    try {
      return await fs.readFile(cacheFile, 'utf8');
    } catch {}
  }
  const res = await fetch(url, { headers: { 'User-Agent': UA, ...extraHeaders } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return await res.text();
}

async function fetchJson(url, cacheFile = null, extraHeaders = {}) {
  return JSON.parse(await fetchText(url, cacheFile, extraHeaders));
}

function loadShowdownModule(jsCode) {
  const ctx = { exports: {} };
  vm.runInNewContext(jsCode, ctx);
  return ctx.exports;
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
        } else inQuotes = false;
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
  '10%': '10%', 'Complete': 'パーフェクト', 'Attack': 'アタック', 'Defense': 'ディフェンス',
  'Speed': 'スピード', 'Origin': 'オリジン', 'Sky': 'スカイ', 'Therian': '霊獣',
  'Black': 'ブラック', 'White': 'ホワイト', 'Resolute': 'かくご', 'Pirouette': 'ステップ',
  'Ash': 'サトシ', 'Bond': 'きずな', 'Blade': 'ブレード', 'Small': '小', 'Large': '大',
  'Super': '特大', 'Unbound': 'ときはなたれし', 'Pom-Pom': 'ぱちぱち', "Pa'u": 'ふらふら',
  'Sensu': 'まいまい', 'Midnight': 'まよなか', 'Dusk': 'たそがれ', 'School': 'むれたすがた',
  'Meteor': 'りゅうせい', 'Dusk-Mane': '日食', 'Dawn-Wings': '月食', 'Ultra': 'ウルトラ',
  'Low-Key': 'ロー', 'Noice': 'ナイス', 'Hangry': 'はらぺこ', 'Crowned': '王',
  'Rapid-Strike': '連撃', 'Ice': '白馬', 'Shadow': '黒馬', 'White-Striped': 'しろすじ',
  'Blue-Striped': 'あおすじ', 'Bloodmoon': '赫月', 'Hero': 'マイティ', 'Droopy': 'たれた',
  'Stretchy': 'のびた', 'Three-Segment': 'みつふし', 'Four': '4ひき',
  'Wellspring': '水', 'Hearthflame': '炎', 'Cornerstone': '岩', 'Terastal': 'テラスタル',
  'Stellar': 'ステラ', 'Sunny': 'たいよう', 'Rainy': 'あまみず', 'Snowy': 'ゆきぐも',
  'Sunshine': 'ポジ', 'Zen': 'ダルマ', 'Galar-Zen': 'ガラルダルマ', 'Sandy': 'すなち',
  'Trash': 'ゴミ', 'Burn': 'ブレイズ', 'Chill': 'フリーズ', 'Douse': 'アクア',
  'Shock': 'イナズマ', 'Eternal': 'えいえん', 'Blue': 'ブルー', 'Yellow': 'イエロー', 'F': '♀',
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
  fluttermane: ['カミ', 'ハバカミ'], chienpao: ['パオ', 'パオジ'], tinglu: ['ディン'],
  chiyu: ['イーユイ'], wochien: ['チオン'], koraidon: ['コライ'], miraidon: ['ミライ'],
  dragonite: ['カイリュ'], gholdengo: ['サフゴ'], dondozo: ['ラッシャ'], garganacl: ['キョジ'],
  glimmora: ['フロル'], archaludon: ['ブリ', 'ブリジュ'], ragingbolt: ['ライコ'],
  gougingfire: ['ホムラ'], walkingwake: ['ミナモ'], roaringmoon: ['ツキ', 'トドロク'],
  ironbundle: ['ツツミ'], ironvaliant: ['ブジン'], ironhands: ['カイナ'], ironmoth: ['ドクガ'],
  irontreads: ['ワダチ'], ironcrown: ['カシラ'], ironboulder: ['イワオ'], mimikyu: ['ミミ'],
  kingambit: ['ドドゲ', 'ゲザン'], annihilape: ['コノヨ'], skeledirge: ['ラウド'],
  meowscarada: ['マスカー', 'マスニャ'], quaquaval: ['ウェーニ'], clodsire: ['ドオー'],
  gliscor: ['グライ'], alomomola: ['ママン'], grimmsnarl: ['ロンゲ'], sneasler: ['オオニュー'],
  kyogre: ['オーガ'], groudon: ['グラ'], eternatus: ['ダイナ', 'ムゲン'], ferrothorn: ['ナット'],
  tapukoko: ['コケコ'], tapulele: ['テテフ'], tapufini: ['レヒレ'], tapubulu: ['ブルル'],
  aegislash: ['ガルド'], celesteela: ['カグヤ'], kartana: ['ツルギ'], dracovish: ['ノラゴン'],
  cinderace: ['エース'], rillaboom: ['ゴリラ'], dragapult: ['ドラパ'], garchomp: ['ガブ'],
  gyarados: ['ギャラ'], tyranitar: ['バンギ'], metagross: ['グロス'], salamence: ['マンダ'],
  volcarona: ['ガモス'], hydreigon: ['サザン'], excadrill: ['ドリュ'], hippowdon: ['カバ'],
  corviknight: ['アマガ'], toxapex: ['ドヒド'], porygon2: ['ポリ2'], porygonz: ['ポリZ'],
};

const POKEAPI_SLUG_MAP = {
  calyrexshadow: 'calyrex-shadow', calyrexice: 'calyrex-ice',
  ogerponwellspring: 'ogerpon-wellspring-mask', ogerponhearthflame: 'ogerpon-hearthflame-mask',
  ogerponcornerstone: 'ogerpon-cornerstone-mask', urshifu: 'urshifu-single-strike',
  urshifurapidstrike: 'urshifu-rapid-strike', ursalunabloodmoon: 'ursaluna-bloodmoon',
  landorustherian: 'landorus-therian', landorus: 'landorus-incarnate',
  thundurustherian: 'thundurus-therian', thundurus: 'thundurus-incarnate',
  tornadustherian: 'tornadus-therian', tornadus: 'tornadus-incarnate',
  enamorustherian: 'enamorus-therian', enamorus: 'enamorus-incarnate',
  zaciancrowned: 'zacian-crowned', zamazentacrowned: 'zamazenta-crowned',
  necrozmaduskmane: 'necrozma-dusk', necrozmadawnwings: 'necrozma-dawn',
  necrozmaultra: 'necrozma-ultra', kyuremblack: 'kyurem-black', kyuremwhite: 'kyurem-white',
  giratinaorigin: 'giratina-origin', giratina: 'giratina-altered',
  dialgaorigin: 'dialga-origin', palkiaorigin: 'palkia-origin',
  rotomwash: 'rotom-wash', rotomheat: 'rotom-heat', rotommow: 'rotom-mow',
  rotomfrost: 'rotom-frost', rotomfan: 'rotom-fan',
  taurospaldeaaqua: 'tauros-paldea-aqua-breed', taurospaldeablaze: 'tauros-paldea-blaze-breed',
  taurospaldeacombat: 'tauros-paldea-combat-breed', indeedeef: 'indeedee-female',
  indeedee: 'indeedee-male', basculegionf: 'basculegion-female', basculegion: 'basculegion-male',
  oinkolognef: 'oinkologne-female', oinkologne: 'oinkologne-male',
  meowsticf: 'meowstic-female', meowstic: 'meowstic-male',
  palafinhero: 'palafin-hero', palafin: 'palafin-zero',
  terapagosterastal: 'terapagos-terastal', terapagosstellar: 'terapagos-stellar',
  mimikyu: 'mimikyu-disguised', eiscue: 'eiscue-ice', eiscuenoice: 'eiscue-noice',
  morpeko: 'morpeko-full-belly', morpekohangry: 'morpeko-hangry', tatsugiri: 'tatsugiri-curly',
  maushold: 'maushold-family-of-four', mausholdfour: 'maushold-family-of-four',
  dudunsparce: 'dudunsparce-two-segment', dudunsparcethreesegment: 'dudunsparce-three-segment',
  lycanroc: 'lycanroc-midday', lycanrocdusk: 'lycanroc-dusk', lycanrocmidnight: 'lycanroc-midnight',
  toxtricity: 'toxtricity-amped', toxtricitylowkey: 'toxtricity-low-key',
  zygarde: 'zygarde-50', zygarde10: 'zygarde-10', zygardecomplete: 'zygarde-complete',
  minior: 'minior-red-meteor', oricorio: 'oricorio-baile', oricoriopompom: 'oricorio-pom-pom',
  oricoriopau: 'oricorio-pau', oricoriosensu: 'oricorio-sensu',
  shayminsky: 'shaymin-sky', shaymin: 'shaymin-land', hoopaunbound: 'hoopa-unbound',
  keldeoresolute: 'keldeo-resolute', keldeo: 'keldeo-ordinary',
  meloetta: 'meloetta-aria', meloettapirouette: 'meloetta-pirouette',
  deoxysattack: 'deoxys-attack', deoxysdefense: 'deoxys-defense',
  deoxysspeed: 'deoxys-speed', deoxys: 'deoxys-normal',
  aegislash: 'aegislash-shield', aegislashblade: 'aegislash-blade',
  wishiwashi: 'wishiwashi-solo', wishiwashischool: 'wishiwashi-school',
  darmanitan: 'darmanitan-standard', darmanitanzen: 'darmanitan-zen',
  darmanitangalar: 'darmanitan-galar-standard', darmanitangalarzen: 'darmanitan-galar-zen',
  wormadam: 'wormadam-plant', wormadamsandy: 'wormadam-sandy', wormadamtrash: 'wormadam-trash',
  gourgeist: 'gourgeist-average', gourgeistsmall: 'gourgeist-small',
  gourgeistlarge: 'gourgeist-large', gourgeistsuper: 'gourgeist-super',
  pumpkaboo: 'pumpkaboo-average', pumpkaboosmall: 'pumpkaboo-small',
  pumpkaboolarge: 'pumpkaboo-large', pumpkaboosuper: 'pumpkaboo-super',
};

function buildJapaneseFormName(id, entry, baseJa) {
  const aliases = new Set(SPECIES_ALIASES[id] || []);
  if (FORM_JA_OVERRIDES[id]) {
    for (const a of FORM_JA_OVERRIDES[id].aliases) aliases.add(a);
    return { ja: FORM_JA_OVERRIDES[id].ja, aliases: [...aliases] };
  }
  const f = entry.forme;
  if (!f) return { ja: baseJa, aliases: [...aliases] };
  if (f === 'Mega') { aliases.add(`M${baseJa}`); return { ja: `メガ${baseJa}`, aliases: [...aliases] }; }
  if (f === 'Mega-X') { aliases.add(`M${baseJa}X`); return { ja: `メガ${baseJa}X`, aliases: [...aliases] }; }
  if (f === 'Mega-Y') { aliases.add(`M${baseJa}Y`); return { ja: `メガ${baseJa}Y`, aliases: [...aliases] }; }
  if (f === 'Primal') return { ja: `ゲンシ${baseJa}`, aliases: [...aliases] };
  if (f === 'Alola') { aliases.add(`A${baseJa}`); return { ja: `アローラ${baseJa}`, aliases: [...aliases] }; }
  if (f === 'Galar') { aliases.add(`G${baseJa}`); return { ja: `ガラル${baseJa}`, aliases: [...aliases] }; }
  if (f === 'Hisui') { aliases.add(`H${baseJa}`); return { ja: `ヒスイ${baseJa}`, aliases: [...aliases] }; }
  if (f === 'Paldea') { aliases.add(`P${baseJa}`); return { ja: `パルデア${baseJa}`, aliases: [...aliases] }; }
  if (TYPE_FORM_JA[f]) return { ja: `${baseJa}(${TYPE_FORM_JA[f]})`, aliases: [...aliases] };
  if (FORME_SUFFIX_JA[f]) {
    if (f === 'F') return { ja: `${baseJa}♀`, aliases: [...aliases] };
    return { ja: `${baseJa}(${FORME_SUFFIX_JA[f]})`, aliases: [...aliases] };
  }
  return { ja: `${baseJa}(${f})`, aliases: [...aliases] };
}

/**
 * Derive smart default Lv.50 EV spread string from Pokémon HOME's top Nature + base stats
 */
function synthesizeSpreadFromNature(natureName, bs) {
  const isPhys = bs[1] >= bs[3];
  if (natureName === 'Jolly') return 'Jolly:4/252/0/0/0/252';
  if (natureName === 'Timid') return 'Timid:4/0/0/252/0/252';
  if (natureName === 'Naive' || natureName === 'Hasty') {
    return isPhys ? `${natureName}:4/252/0/0/0/252` : `${natureName}:4/0/0/252/0/252`;
  }
  if (natureName === 'Adamant') {
    return bs[5] >= 90 ? 'Adamant:4/252/0/0/0/252' : 'Adamant:252/252/4/0/0/0';
  }
  if (natureName === 'Modest') {
    return bs[5] >= 90 ? 'Modest:4/0/0/252/0/252' : 'Modest:252/0/4/252/0/0';
  }
  if (natureName === 'Impish' || natureName === 'Bold' || natureName === 'Relaxed') {
    return `${natureName}:252/0/252/0/4/0`;
  }
  if (natureName === 'Careful' || natureName === 'Calm' || natureName === 'Sassy') {
    return `${natureName}:252/0/4/0/252/0`;
  }
  if (natureName === 'Brave') return 'Brave:252/252/4/0/0/0';
  if (natureName === 'Quiet') return 'Quiet:252/0/4/252/0/0';
  return isPhys ? `${natureName}:4/252/0/0/0/252` : `${natureName}:4/0/0/252/0/252`;
}

async function fetchOfficialPokemonHomeLatestSingles() {
  const listRes = await fetch('https://api.battle.pokemon-home.com/tt/cbd/competition/rankmatch/list', {
    method: 'POST',
    headers: {
      accept: 'application/json, text/javascript, */*; q=0.01',
      countrycode: '304',
      authorization: 'Bearer',
      langcode: '1',
      'user-agent': UA,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ soft: 'Sc' }),
  });
  if (!listRes.ok) throw new Error(`Pokémon HOME list API failed: HTTP ${listRes.status}`);
  const listJson = await listRes.json();

  const seasonNums = Object.keys(listJson.list || {})
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => b - a);

  let chosen = null;
  for (const sNum of seasonNums) {
    const comps = Object.values(listJson.list[String(sNum)] || {});
    const single = comps.find((c) => Number(c.rule) === 0 && Number(c.cnt) > 0);
    if (single) {
      chosen = single;
      break;
    }
  }
  if (!chosen) throw new Error('No official Pokémon HOME Singles season found');

  const { cId, rst, ts2, season, name, cnt } = chosen;
  console.log(`Fetching Official Pokémon HOME ${name} Singles (cId=${cId}, trainers=${cnt}, ts=${ts2})...`);

  const baseUrl = `https://resource.pokemon-home.com/battledata/ranking/scvi/${cId}/${rst}/${ts2}`;
  const homeHeaders = { accept: 'application/json', 'user-agent': UA };

  const [rankList, ...pdetails] = await Promise.all([
    fetchJson(`${baseUrl}/pokemon`, null, homeHeaders),
    ...Array.from({ length: 6 }, (_, i) =>
      fetchJson(`${baseUrl}/pdetail-${i + 1}`, null, homeHeaders).catch(() => ({}))
    ),
  ]);

  const detailByNum = {};
  for (const part of pdetails) {
    Object.assign(detailByNum, part);
  }

  return {
    season,
    seasonName: name,
    trainers: cnt,
    cId,
    ts2,
    rankList,
    detailByNum,
  };
}

async function main() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const cacheDir = '/tmp/s';

  console.log('Loading Showdown Pokédex/Moves/Items/Abilities + PokéAPI Japanese CSVs...');
  const [
    showdownDex,
    showdownMoves,
    showdownItemsJs,
    showdownAbilsJs,
    pokemonCsv,
    speciesNamesCsv,
    movesCsv,
    moveNamesCsv,
    moveFlavorCsv,
    abilitiesCsv,
    abilityNamesCsv,
    itemsCsv,
    itemNamesCsv,
    homeData,
  ] = await Promise.all([
    fetchJson('https://play.pokemonshowdown.com/data/pokedex.json', path.join(cacheDir, 'pokedex.json')),
    fetchJson('https://play.pokemonshowdown.com/data/moves.json', path.join(cacheDir, 'moves.json')),
    fetchText('https://play.pokemonshowdown.com/data/items.js', path.join(cacheDir, 'items.js')),
    fetchText('https://play.pokemonshowdown.com/data/abilities.js', path.join(cacheDir, 'abilities.js')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon.csv', path.join(cacheDir, 'pokemon.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv', path.join(cacheDir, 'pokemon_species_names.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/moves.csv', path.join(cacheDir, 'moves.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/move_names.csv', path.join(cacheDir, 'move_names.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/move_flavor_text.csv', path.join(cacheDir, 'move_flavor_text.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/abilities.csv', path.join(cacheDir, 'abilities.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/ability_names.csv', path.join(cacheDir, 'ability_names.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/items.csv', path.join(cacheDir, 'items.csv')),
    fetchText('https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/item_names.csv', path.join(cacheDir, 'item_names.csv')),
    fetchOfficialPokemonHomeLatestSingles(),
  ]);

  const showdownItems = loadShowdownModule(showdownItemsJs).BattleItems;
  const showdownAbils = loadShowdownModule(showdownAbilsJs).BattleAbilities;

  // Build exact Gen 9 numeric ID -> Showdown slug lookups (strictly prefer standard Gen 9 entries over Past duplicates)
  const itemByNum = new Map();
  for (const [k, v] of Object.entries(showdownItems)) {
    if (!v.num) continue;
    if (!itemByNum.has(v.num) || !v.isNonstandard) {
      itemByNum.set(v.num, k);
    }
  }

  const abilByNum = new Map();
  for (const [k, v] of Object.entries(showdownAbils)) {
    if (!v.num) continue;
    if (!abilByNum.has(v.num) || !v.isNonstandard) {
      abilByNum.set(v.num, k);
    }
  }

  const moveByNum = new Map();
  for (const [k, v] of Object.entries(showdownMoves)) {
    if (!v.num || v.isZ || v.isMax) continue;
    if (!moveByNum.has(v.num) || !v.isNonstandard) {
      moveByNum.set(v.num, k);
    }
  }

  // Japanese dictionaries from PokéAPI CSVs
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

  // Official Japanese move descriptions (prefer SV mainline version groups 27/26/25 > SwSh 20 > BDSP 23 > USUM 18; deprioritize Legends 24/30)
  const VG_PRIORITY = { 27: 100, 26: 99, 25: 98, 22: 92, 21: 91, 20: 90, 23: 85, 18: 80, 17: 78, 16: 75, 15: 74, 14: 70, 11: 68, 24: 20, 30: 15, 31: 12, 32: 10 };
  const moveNumToDesc = new Map(); // moveId -> { score, text }
  for (const r of parseCsv(moveFlavorCsv)) {
    if (r.language_id !== '11' && r.language_id !== '1') continue;
    const mid = Number(r.move_id);
    const vg = Number(r.version_group_id);
    const txt = String(r.flavor_text || '').replace(/\s+/g, ' ').trim();
    if (!txt) continue;
    const baseScore = VG_PRIORITY[vg] ?? Math.min(60, vg);
    const langBonus = r.language_id === '11' ? 500 : 0; // Prefer kanji+kana (11) over all-kana (1)
    const score = langBonus + baseScore;
    const prev = moveNumToDesc.get(mid);
    if (!prev || score > prev.score) {
      moveNumToDesc.set(mid, { score, text: txt });
    }
  }

  const moveIdToJa = new Map();
  const moveIdToDesc = new Map();
  for (const r of parseCsv(movesCsv)) {
    const mid = Number(r.id);
    const slug = toId(r.identifier);
    const ja = moveNumToJa.get(mid);
    if (ja) moveIdToJa.set(slug, ja);
    const descObj = moveNumToDesc.get(mid);
    if (descObj?.text) moveIdToDesc.set(slug, descObj.text);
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
    silverpowder: 'ぎんのこな', fairyfeather: 'ようせいのハネ',
  };
  for (const [k, v] of Object.entries(EXTRA_ITEM_JA)) {
    if (!itemIdToJa.has(k)) itemIdToJa.set(k, v);
  }

  // Build Complete All-1,025 National Dex + All Battle Forms
  const dexPokemon = {};
  const baseShowdownByNum = new Map();
  const coveredSpeciesNums = new Set();

  for (const [id, entry] of Object.entries(showdownDex)) {
    if (!entry.num || entry.num < 1 || entry.num > 1025) continue;
    if (['CAP', 'Pokestar', 'Custom'].includes(entry.isNonstandard)) continue;
    if (entry.forme && SKIP_COSMETIC_FORMES.has(entry.forme)) continue;

    coveredSpeciesNums.add(entry.num);
    if (!entry.forme && !baseShowdownByNum.has(entry.num)) {
      baseShowdownByNum.set(entry.num, id);
    }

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

  // Resolve Pokémon HOME (num, form) -> Showdown ID
  function resolveHomeToShowdownId(num, form) {
    const key = `${num}-${form}`;
    if (HOME_FORM_TO_SHOWDOWN[key] && dexPokemon[HOME_FORM_TO_SHOWDOWN[key]]) {
      return HOME_FORM_TO_SHOWDOWN[key];
    }
    // Special competitive defaults: HOME stores Zacian-Crowned under 888-0 and Zamazenta-Crowned under 889-0
    if (num === 888 && form === 0) return 'zaciancrowned';
    if (num === 889 && form === 0) return 'zamazentacrowned';
    const baseId = baseShowdownByNum.get(num);
    if (baseId && dexPokemon[baseId]) return baseId;
    return null;
  }

  // Official Top 150 Rank lookup from HOME pokemon endpoint
  const officialRankMap = new Map(); // showdownId -> 1..150
  homeData.rankList.forEach((entry, idx) => {
    const sid = resolveHomeToShowdownId(Number(entry.id), Number(entry.form));
    if (sid && !officialRankMap.has(sid)) {
      officialRankMap.set(sid, idx + 1);
    }
  });

  // Convert EVERY Pokémon in HOME pdetail-1..6 into our clean stats structure
  const statRecords = [];
  const addedIds = new Set();

  function buildStatEntry(sid, rank, temoti) {
    const pDex = dexPokemon[sid];
    if (!pDex || !temoti) return null;

    const moves = (temoti.waza || [])
      .map((x) => [moveByNum.get(Number(x.id)), Number(x.val)])
      .filter(([m, val]) => m && Number.isFinite(val) && val > 0);

    const tera = (temoti.terastal || [])
      .map((x) => [HOME_TYPE_BY_ID[Number(x.id)], Number(x.val)])
      .filter(([t, val]) => t && Number.isFinite(val) && val > 0);

    const items = (temoti.motimono || [])
      .map((x) => [itemByNum.get(Number(x.id)), Number(x.val)])
      .filter(([it, val]) => it && Number.isFinite(val) && val > 0);

    const abilities = (temoti.tokusei || [])
      .map((x) => [abilByNum.get(Number(x.id)), Number(x.val)])
      .filter(([ab, val]) => ab && Number.isFinite(val) && val > 0);

    const natures = (temoti.seikaku || [])
      .map((x) => [HOME_NATURE_BY_ID[Number(x.id)], Number(x.val)])
      .filter(([n, val]) => n && Number.isFinite(val) && val >= 0.5)
      .slice(0, 6);

    const spreads = natures.slice(0, 5).map(([nat, pct]) => [
      synthesizeSpreadFromNature(nat, pDex.bs),
      pct,
    ]);

    return {
      id: sid,
      rank: rank || 0, // 1..150 for official Top 150, 0 for rank 151+
      moves,
      tera,
      items,
      abilities,
      natures,
      spreads,
    };
  }

  for (const [numStr, formsObj] of Object.entries(homeData.detailByNum)) {
    const num = Number(numStr);
    for (const [formStr, fData] of Object.entries(formsObj || {})) {
      const form = Number(formStr);
      const sid = resolveHomeToShowdownId(num, form);
      if (!sid || addedIds.has(sid)) continue;
      const rec = buildStatEntry(sid, officialRankMap.get(sid) || 0, fData?.temoti);
      if (!rec) continue;
      statRecords.push(rec);
      addedIds.add(sid);

      // Mirror HOME aggregated Ogerpon (1017-0) into the 3 mask forms with exact locked Tera & Mask item
      if (sid === 'ogerpon') {
        const maskConfigs = [
          ['ogerponhearthflame', 'fire', 'hearthflamemask', 'moldbreaker'],
          ['ogerponwellspring', 'water', 'wellspringmask', 'waterabsorb'],
          ['ogerponcornerstone', 'rock', 'cornerstonemask', 'sturdy'],
        ];
        for (const [msid, mTera, mItem, mAbil] of maskConfigs) {
          if (dexPokemon[msid] && !addedIds.has(msid)) {
            statRecords.push({
              ...rec,
              id: msid,
              rank: rec.rank,
              tera: [[mTera, 100.0]],
              items: [[mItem, 100.0]],
              abilities: [[mAbil, 100.0]],
            });
            addedIds.add(msid);
          }
        }
      }
      // Mirror Zacian-Crowned / Zamazenta-Crowned to base forms too just in case
      if (sid === 'zaciancrowned' && !addedIds.has('zacian')) {
        statRecords.push({ ...rec, id: 'zacian', rank: 0 });
        addedIds.add('zacian');
      }
      if (sid === 'zamazentacrowned' && !addedIds.has('zamazenta')) {
        statRecords.push({ ...rec, id: 'zamazenta', rank: 0 });
        addedIds.add('zamazenta');
      }
    }
  }

  // Sort: Official Top 1..150 first (with exact HOME rank order), then remaining SV species by dex number
  statRecords.sort((a, b) => {
    const ra = a.rank > 0 ? a.rank : 9999;
    const rb = b.rank > 0 ? b.rank : 9999;
    if (ra !== rb) return ra - rb;
    return (dexPokemon[a.id]?.num || 9999) - (dexPokemon[b.id]?.num || 9999);
  });

  // Build All Moves dictionary (with PP, official SV Japanese descriptions, and structured battle effect tags)
  const STAT_SHORT_JA = { atk: 'A', def: 'B', spa: 'C', spd: 'D', spe: 'S', accuracy: '命中', evasion: '回避' };
  const STATUS_JA = { brn: 'やけど', par: 'まひ', psn: 'どく', tox: 'もうどく', slp: 'ねむり', frz: 'こおり' };
  const VOLATILE_JA = { flinch: 'ひるみ', confusion: 'こんらん' };

  function fmtBoostsJa(boosts, targetPrefix) {
    if (!boosts) return '';
    const parts = Object.entries(boosts)
      .filter(([, v]) => v)
      .map(([k, v]) => `${STAT_SHORT_JA[k] || k}${v > 0 ? `+${v}` : v}`);
    return parts.length ? `${targetPrefix}${parts.join('・')}` : '';
  }

  function extractMoveEffectTags(mv) {
    const tags = [];
    if (mv.priority > 0) tags.push(`先制 +${mv.priority}`);
    else if (mv.priority < 0) tags.push(`後攻 ${mv.priority}`);

    if (mv.willCrit) tags.push('確定急所');
    else if ((mv.critRatio || 1) >= 2) tags.push('急所に当たりやすい');

    if (Array.isArray(mv.multihit)) tags.push(`${mv.multihit[0]}〜${mv.multihit[1]}回連続`);
    else if (typeof mv.multihit === 'number') tags.push(`${mv.multihit}回連続`);

    if (mv.recoil) tags.push(`反動 ${mv.recoil[0]}/${mv.recoil[1]}`);
    if (mv.drain) tags.push(`与ダメの${Math.round((mv.drain[0] / mv.drain[1]) * 100)}%回復`);
    if (mv.heal) tags.push(`最大HPの${Math.round((mv.heal[0] / mv.heal[1]) * 100)}%回復`);
    if (mv.ohko) tags.push('一撃必殺');
    if (mv.selfSwitch) tags.push('攻撃後に交代');
    if (mv.forceSwitch) tags.push('相手を強制交代');
    if (mv.breaksProtect) tags.push('まもる貫通');
    if (mv.flags?.bypasssub) tags.push('みがわり貫通');
    if (mv.flags?.protect === undefined && mv.category !== 'Status') tags.push('まもる不可');

    // Primary boosts (status moves or guaranteed self-boosts)
    if (mv.boosts) {
      const isSelfTarget = ['self', 'allySide', 'allies'].includes(mv.target);
      const bStr = fmtBoostsJa(mv.boosts, isSelfTarget ? '自分' : '相手');
      if (bStr) tags.push(bStr);
    }
    if (mv.self?.boosts) {
      const bStr = fmtBoostsJa(mv.self.boosts, '自分');
      if (bStr) tags.push(bStr);
    }
    if (mv.status && STATUS_JA[mv.status]) {
      tags.push(`相手を${STATUS_JA[mv.status]}`);
    }

    // Secondary effects with exact probability
    const secs = Array.isArray(mv.secondaries) ? mv.secondaries : mv.secondary ? [mv.secondary] : [];
    for (const sec of secs) {
      if (!sec) continue;
      const ch = sec.chance ? `${sec.chance}%で` : '';
      if (sec.status && STATUS_JA[sec.status]) tags.push(`${ch}${STATUS_JA[sec.status]}`);
      if (sec.volatileStatus && VOLATILE_JA[sec.volatileStatus]) tags.push(`${ch}${VOLATILE_JA[sec.volatileStatus]}`);
      if (sec.boosts) {
        const bStr = fmtBoostsJa(sec.boosts, '相手');
        if (bStr) tags.push(`${ch}${bStr}`);
      }
      if (sec.self?.boosts) {
        const bStr = fmtBoostsJa(sec.self.boosts, '自分');
        if (bStr) tags.push(`${ch}${bStr}`);
      }
    }

    return [...new Set(tags)].slice(0, 6);
  }

  const EXTRA_MOVE_JA = {
    visegrip: 'はさむ',
  };
  const EXTRA_MOVE_DESC_JA = {
    visegrip: '大きな ハサミで 相手を 両側から 挟んで 攻撃する。',
    blazingtorque: 'スターモービル専用技。炎をまとって突進し、30%の確率で相手をやけど状態にする。',
    combattorque: 'スターモービル専用技。激しい衝撃で攻撃し、30%の確率で相手をまひ状態にする。',
    magicaltorque: 'スターモービル専用技。不思議な力で攻撃し、30%の確率で相手をこんらん状態にする。',
    noxioustorque: 'スターモービル専用技。毒をまき散らして攻撃し、30%の確率で相手をどく状態にする。',
    wickedtorque: 'スターモービル専用技。邪悪なオーラで攻撃し、10%の確率で相手をねむり状態にする。',
  };
  const TYPE_JA_MAP = {
    bug: 'むし', dark: 'あく', dragon: 'ドラゴン', electric: 'でんき', fairy: 'フェアリー',
    fighting: 'かくとう', fire: 'ほのお', flying: 'ひこう', ghost: 'ゴースト', grass: 'くさ',
    ground: 'じめん', ice: 'こおり', poison: 'どく', psychic: 'エスパー', rock: 'いわ',
    steel: 'はがね', water: 'みず',
  };

  const dexMoves = {};
  let descCount = 0;
  for (const [id, mv] of Object.entries(showdownMoves)) {
    if (mv.isZ || mv.isMax || mv.isNonstandard === 'CAP' || mv.isNonstandard === 'LGPE') continue;
    let ja = moveIdToJa.get(id) || EXTRA_MOVE_JA[id] || mv.name;
    let desc = moveIdToDesc.get(id) || EXTRA_MOVE_DESC_JA[id] || '';
    if (id.startsWith('hiddenpower') && id.length > 11) {
      const tSlug = id.slice(11);
      const tJa = TYPE_JA_MAP[tSlug] || tSlug;
      ja = `めざめるパワー(${tJa})`;
      desc = `個体値によってタイプが変わる特殊技（${tJa}タイプ）。`;
    }
    if (!desc) desc = mv.shortDesc || '';
    if (desc) descCount++;
    const eff = extractMoveEffectTags(mv);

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
      pp: mv.pp || 0,
      prio: mv.priority || 0,
      ...(desc ? { desc } : {}),
      ...(eff.length ? { eff } : {}),
      ...(multihit ? { mh: multihit } : {}),
      ...(flags.length ? { fl: flags } : {}),
    };
  }
  console.log(`Move Japanese descriptions covered: ${descCount}/${Object.keys(dexMoves).length}`);

  const regulationMeta = {
    season: homeData.season,
    label: `SV ランクバトル シングル ${homeData.seasonName}（公式HOME）`,
    source: 'Pokémon HOME 公式ランクバトル統計 (sv.pokedb.tokyo 準拠)',
    trainers: homeData.trainers,
    updatedAt: new Date().toISOString().slice(0, 10),
  };

  const dexPayload = {
    generatedAt: new Date().toISOString(),
    regulation: regulationMeta,
    pokemon: dexPokemon,
    moves: dexMoves,
    abilities: Object.fromEntries(abilIdToJa.entries()),
    items: Object.fromEntries(itemIdToJa.entries()),
  };

  const statsPayload = {
    ...regulationMeta,
    pokemon: statRecords,
  };

  await fs.writeFile(path.join(DATA_DIR, 'dex.json'), JSON.stringify(dexPayload));
  await fs.writeFile(path.join(DATA_DIR, 'stats-latest.json'), JSON.stringify(statsPayload));

  console.log(
    `Done! SpeciesCovered=${coveredSpeciesNums.size}/1025, TotalForms=${Object.keys(dexPokemon).length}, HOME Stats=${statRecords.length} (Top 150 ranked), Moves=${Object.keys(dexMoves).length}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
