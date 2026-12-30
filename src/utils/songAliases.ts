import { useEffect, useState } from 'react';

function normalizeSongTitle(title: string): string {
  return title.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

const CUSTOM_ALIASES_STORAGE_KEY = 'mdxm_song_aliases_v1';
const MAX_CUSTOM_SONGS = 300;
const MAX_ALIASES_PER_SONG = 5;
const MAX_ALIAS_LENGTH = 40;

// Hiragana / Katakana -> Hepburn Romaji tables (digraphs matched before monographs)
const DIGRAPH_MAP: Record<string, string> = {
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo',
  しゃ: 'sha', しゅ: 'shu', しょ: 'sho', しぇ: 'she',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho', ちぇ: 'che',
  にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo',
  みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo',
  ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo', じぇ: 'je',
  ぢゃ: 'ja', ぢゅ: 'ju', ぢょ: 'jo',
  びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
  ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo', ふゅ: 'fyu',
  うぃ: 'wi', うぇ: 'we', うぉ: 'wo',
  ゔぁ: 'va', ゔぃ: 'vi', ゔぇ: 've', ゔぉ: 'vo', ゔゅ: 'vyu',
  てぃ: 'ti', でぃ: 'di', とぅ: 'tu', どぅ: 'du', てゅ: 'tyu', でゅ: 'dyu',
  つぁ: 'tsa', つぃ: 'tsi', つぇ: 'tse', つぉ: 'tso',
  くぁ: 'kwa', くぃ: 'kwi', くぇ: 'kwe', くぉ: 'kwo',
  ぐぁ: 'gwa', いぇ: 'ye', すぃ: 'si', ずぃ: 'zi',
};

const MONOGRAPH_MAP: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', ゐ: 'wi', ゑ: 'we', を: 'wo', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ゔ: 'vu',
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o',
  ゃ: 'ya', ゅ: 'yu', ょ: 'yo', ゎ: 'wa',
};

function toHiragana(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    // Katakana U+30A1..U+30F6 -> Hiragana U+3041..U+3096
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCharCode(code - 0x60);
    } else {
      out += input[i];
    }
  }
  return out;
}

/**
 * Converts Hiragana and Katakana substrings in `text` to lowercase Hepburn romaji.
 * Returns empty string when the input contains no kana characters.
 */
export function kanaToRomaji(text: string): string {
  if (!text) return '';
  const hira = toHiragana(text.normalize('NFKC'));
  let hasKana = false;
  let out = '';

  for (let i = 0; i < hira.length; i++) {
    const ch = hira[i];
    // Long vowel mark (ー): omit duplication so common searches ("gosuto", "rorin") match naturally
    if (ch === 'ー') {
      hasKana = true;
      continue;
    }

    // Small tsu (っ): double the following consonant
    if (ch === 'っ') {
      hasKana = true;
      const nextPair = hira.slice(i + 1, i + 3);
      const nextSingle = hira[i + 1] || '';
      const nextRomaji = DIGRAPH_MAP[nextPair] || MONOGRAPH_MAP[nextSingle] || '';
      if (nextRomaji && /^[bcdfghjklmnpqrstvwxyz]/.test(nextRomaji)) {
        out += nextRomaji.startsWith('ch') ? 't' : nextRomaji[0];
      }
      continue;
    }

    const pair = hira.slice(i, i + 2);
    if (pair.length === 2 && DIGRAPH_MAP[pair]) {
      hasKana = true;
      out += DIGRAPH_MAP[pair];
      i += 1;
      continue;
    }

    if (MONOGRAPH_MAP[ch]) {
      hasKana = true;
      out += MONOGRAPH_MAP[ch];
      continue;
    }

    out += ch.toLowerCase();
  }

  return hasKana ? out.replace(/\s+/g, ' ').trim() : '';
}

// Curated offline dictionary of popular maimai DX Kanji titles, English translations, and community nicknames.
// Keys are normalized via normalizeSongTitle() at load time so full-width/case variants match automatically.
const RAW_CURATED_ALIASES: Array<[string, string[]]> = [
  // Iconic maimai Originals & Bosses
  ['系ぎて', ['tsunagite', 'tsunagi']],
  ['封焔の135秒', ['fuuen', 'fuen', '135s', '135 seconds']],
  ['怒槌', ['ikazuchi', 'thunder']],
  ['業 -善なる神とこの世の悪について-', ['gou', 'karma']],
  ['祈 -我ら神祖と共に歩む者なり-', ['inori', 'prayer']],
  ['宿星審判', ['shukusei shinpan', 'shukusei']],
  ['神威', ['kamui']],
  ['天火明命', ['amaterasu', 'amenohoakari', 'tenka']],
  ['世界制服', ['sekai seifuku', 'world domination']],
  ['大宇宙ステージ', ['daiuchuu stage', 'daiuchu']],
  ['終幕の傀儡', ['shuumaku no kugutsu', 'shumaku', 'kugutsu']],
  ['色彩過剰のダイアリーミュージック', ['shikisai kajou', 'diary music']],
  ['魔法仕掛けのファンタジア', ['mahoujikake', 'mahou jikake', 'fantasia']],
  ['PANDORA PARADOXXX', ['pandora', 'pp']],
  ['QZKago Requiem', ['qzkago', 'qz', 'kago']],
  ['Garakuta Doll Play', ['garakuta', 'gdp']],
  ['Oshama Scramble!', ['oshama']],
  ['FREEDOM DiVE (tpz Overcute Remix)', ['freedom dive', 'fd', 'tpz']],
  ['FREEDOM DiVE', ['freedom dive', 'fd']],
  ['Caliburne ~Story of the Legendary sword~', ['caliburne', 'excalibur']],
  ['Excalibur ~Revived resolution~', ['excalibur']],
  ['Glorious Crown', ['glorious crown', 'gc']],
  ['TiamaT:F minor', ['tiamat']],
  ['the EmpErroR', ['emperor']],
  ['Schwartzchild', ['schwarzschild']],
  ['Schwarzschild', ['schwarzschild']],
  ['Solips', ['solips']],
  ['Latent Kingdom', ['latent']],
  ['Xaleid◆scopiX', ['xaleidscopix', 'xaleid', 'kaleid']],
  ['raputa', ['raputa']],
  ['BREaK! BREaK! BREaK!', ['break break break', 'bbb']],
  ['Valsqotch', ['valsqotch']],
  ['Regulus', ['regulus']],
  ['躯樹の墓守', ['kuju no hakamori', 'kuju', 'hakamori']],
  ['審判', ['shinpan']],
  ['月詠に鳴る', ['tsukuyomi ni naru', 'tsukuyomi']],
  ['花と、雪と、ドラムンベース。', ['hana to yuki', 'dnb']],
  ['翠杜', ['midori', 'suito']],
  ['頓珍漢の宴', ['tonchinkan']],
  ['猛進ソリストライフ！', ['moushin soloist']],
  ['白ゆき', ['shirayuki']],
  ['四月の雨', ['shigatsu no ame', 'april rain']],
  ['言ノ葉カルマ', ['kotonoha karma']],
  ['言ノ葉遊戯', ['kotonoha yuugi', 'kotonoha yugi']],
  ['悪戯', ['itazura']],
  ['洗脳', ['sennou', 'brainwash']],
  ['泡沫', ['utakata']],
  ['星詠みとデスペラード', ['hoshiyomi', 'desperado']],
  ['冬のこもりうた', ['fuyu no komoriuta']],
  ['一か罰', ['ichi ka bachi', 'ichikabachi']],
  ['夢花火', ['yumehanabi', 'yume hanabi']],
  ['天国と地獄', ['tengoku to jigoku', 'heaven and hell']],
  ['火炎地獄', ['kaen jigoku']],
  ['雷切-RAIKIRI-', ['raikiri']],
  ['居並ぶ山のさだめ', ['inarabu yama']],
  ['剣を抜け！', ['ken wo nuke']],
  ['鼓動', ['kodou']],
  ['紅星ミゼラブル～廃憶編', ['kousei miserable']],
  // Vocaloid / niconico classics
  ['ゴーストルール', ['ghost rule', 'ghostrule']],
  ['千本桜', ['senbonzakura', 'thousand cherry']],
  ['六兆年と一夜物語', ['rokuchounen', 'six trillion years', '6 trillion']],
  ['初音ミクの消失', ['shoushitsu', 'disappearance of hatsune miku']],
  ['初音ミクの激唱', ['gekishou', 'intense voice of hatsune miku']],
  ['脳漿炸裂ガール', ['noushou sakuretsu', 'brain fluid explosion girl']],
  ['裏表ラバーズ', ['ura omote lovers', 'two faced lovers']],
  ['ローリンガール', ['rolling girl']],
  ['ワールズエンド・ダンスホール', ['worlds end dancehall', 'world end dancehall']],
  ['アンハッピーリフレイン', ['unhappy refrain']],
  ['炉心融解', ['roshin yuukai', 'meltdown']],
  ['天ノ弱', ['amanojaku', 'amanoyaku']],
  ['ロストワンの号哭', ['lost one weeping', 'lost one no goukoku']],
  ['アスノヨゾラ哨戒班', ['asuno yozora', 'asunoyozora', 'night sky patrol']],
  ['地球最後の告白を', ['chikyuu saigo', 'last confession']],
  ['命に嫌われている', ['inochi ni kirawareteiru', 'hated by life']],
  ['神っぽいな', ['kamippoina', 'god-ish', 'godish']],
  ['強風オールバック', ['kyoufuu all back', 'kyofu all back', 'slicked back']],
  ['帝国少女', ['teikoku shoujo', 'imperial girl']],
  ['劣等上等', ['rettou joutou', 'bring it on']],
  ['砂の惑星 feat. HATSUNE MIKU', ['suna no wakusei', 'sand planet', 'dune']],
  ['乙女解剖', ['otome kaibou', 'otome dissection']],
  ['ヒバナ', ['hibana']],
  ['ヴァンパイア', ['vampire']],
  ['メルト', ['melt']],
  ['マトリョシカ', ['matryoshka']],
  ['パンダヒーロー', ['panda hero']],
  ['太陽系デスコ', ['taiyoukei disco', 'solar system disco']],
  ['エイリアンエイリアン', ['alien alien']],
  ['シャルル', ['charles']],
  ['雨とペトラ', ['ame to petra']],
  ['命ばっかり', ['inochi bakkari']],
  ['ベノム', ['venom']],
  ['ダーリンダンス', ['darling dance']],
  ['フォニイ', ['phony']],
  ['きゅうくらりん', ['kyuukurarin', 'kyukurarin']],
  ['ラグトレイン', ['lagtrain', 'lag train']],
  ['オーバーライド', ['override']],
  ['メズマライザー', ['mesmerizer']],
  ['テトリス', ['tetris']],
  ['モニタリング', ['monitoring']],
  ['人マニア', ['hitomania', 'hito mania']],
  ['イガク', ['igaku', 'medicine']],
  ['モエチャッカファイア', ['moechakkafire', 'moe chakka fire']],
  ['化けの花', ['bakenohana', 'bake no hana']],
  ['テオ', ['teo']],
  ['可愛くてごめん', ['kawaikute gomen', 'sorry for being cute']],
  ['悪ノ娘', ['aku no musume', 'daughter of evil']],
  ['悪ノ召使', ['aku no meshitsukai', 'servant of evil']],
  ['いーあるふぁんくらぶ', ['ii aru fan club', '1 2 fanclub']],
  ['からくりピエロ', ['karakuri pierrot']],
  ['深海少女', ['shinkai shoujo', 'deep sea girl']],
  ['東京テディベア', ['tokyo teddy bear']],
  ['ブリキノダンス', ['buriki no dance', 'tinplate dance']],
  ['妄想感傷代償連盟', ['mousou kanshou', 'mkdr']],
  ['夜咄ディセイブ', ['yobanashi deceive']],
  ['カゲロウデイズ', ['kagerou daze', 'kagerou days']],
  ['チルドレンレコード', ['children record']],
  ['バレリーコ', ['baleriko', 'ballerina']],
  ['脱法ロック', ['dappou rock', 'law evading rock']],
  ['チュルリラ・チュルリラ・ダッダッダ！', ['chururira']],
  ['ロキ', ['roki']],
  ['KING', ['king']],
  // Touhou classics
  ['Bad Apple!! feat.nomico', ['bad apple']],
  ['ナイト・オブ・ナイツ', ['night of nights', 'knight of nights']],
  ['最終鬼畜妹フランドール・S', ['un owen', 'flandre', 'saishuu kichiku']],
  ['最終鬼畜妹・一部声', ['un owen', 'flandre', 'saishuu kichiku']],
  ['魔理沙は大変なものを盗んでいきました', ['marisa stole', 'marisa wa taihen']],
  ['チルノのパーフェクトさんすう教室', ['cirno', 'perfect math class']],
  ['患部で止まってすぐ溶ける～狂気の優曇華院', ['kanbu', 'overdrive', 'udongein']],
  ['色は匂へど散りぬるを', ['iro wa nioedo']],
  ['月に叢雲華に風', ['tsuki ni murakumo']],
  ['幻想のサテライト', ['gensou no satellite', 'satellite']],
  ['神々が恋した幻想郷', ['kamigami ga koishita']],
  ['亡き王女の為のセプテット', ['septette for the dead princess']],
  ['ネイティブフェイス', ['native faith']],
  ['砕月', ['broken moon', 'saigetsu']],
  ['竹', ['take', 'bamboo']],
  // POPS & ANIME classics
  ['夜に駆ける', ['yoru ni kakeru', 'racing into the night']],
  ['アイドル', ['idol', 'oshi no ko']],
  ['怪物', ['kaibutsu', 'monster']],
  ['群青', ['gunjou']],
  ['祝福', ['shukufuku', 'the blessing']],
  ['勇者', ['yuusha', 'frieren']],
  ['紅蓮華', ['gurenge', 'demon slayer']],
  ['炎', ['homura']],
  ['廻廻奇譚', ['kaikai kitan', 'jjk']],
  ['残酷な天使のテーゼ', ['zankoku na tenshi', 'cruel angel thesis', 'evangelion']],
  ['回レ！雪月花', ['maware setsugetsuka']],
  ['うっせぇわ', ['usseewa', 'ussewa']],
  ['踊', ['odo']],
  ['唱', ['show']],
  ['新時代', ['shinjidai', 'new genesis']],
  ['白日', ['hakujitsu']],
  ['前前前世', ['zenzenzense']],
  ['打上花火', ['uchiage hanabi', 'fireworks']],
  ['ピースサイン', ['peace sign']],
  ['インフェルノ', ['inferno']],
  ['青と夏', ['ao to natsu']],
  ['ミックスナッツ', ['mixed nuts']],
  ['Bling-Bang-Bang-Born', ['bbbb', 'bling bang']],
  ['オトノケ', ['otonoke', 'dandadan']],
  ['ただ君に晴れ', ['tada kimi ni hare']],
  ['春を告げる', ['haru wo tsugeru']],
  ['恋愛サーキュレーション', ['renai circulation']],
  ['白金ディスコ', ['platinum disco', 'hakkin disco']],
  ['コネクト', ['connect', 'madoka']],
  ['紅蓮の弓矢', ['guren no yumiya', 'attack on titan']],
  ['シュガーソングとビターステップ', ['sugar song and bitter step', 'ssbs']],
  ['ようこそジャパリパークへ', ['youkoso japari park', 'kemono friends']],
  ['おジャ魔女カーニバル!!', ['ojamajo carnival']],
  ['創聖のアクエリオン', ['sousei no aquarion']],
  ['God knows...', ['god knows', 'haruhi']],
];

const CURATED_ALIAS_MAP = new Map<string, string[]>();
for (const [title, aliases] of RAW_CURATED_ALIASES) {
  const key = normalizeSongTitle(title);
  const existing = CURATED_ALIAS_MAP.get(key) || [];
  CURATED_ALIAS_MAP.set(key, Array.from(new Set([...existing, ...aliases.map((a) => a.toLowerCase())])));
}

type Listener = (map: Record<string, string[]>) => void;
const listeners = new Set<Listener>();
let customCache: Record<string, string[]> | null = null;

function sanitizeAliasesRecord(raw: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let count = 0;
  for (const [rawKey, val] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_CUSTOM_SONGS) break;
    if (!rawKey || rawKey === '__proto__' || rawKey === 'constructor' || rawKey === 'prototype') continue;
    const key = normalizeSongTitle(rawKey);
    if (!key) continue;
    const list = Array.isArray(val)
      ? val
          .filter((a): a is string => typeof a === 'string')
          .map((a) => a.trim().slice(0, MAX_ALIAS_LENGTH))
          .filter(Boolean)
      : [];
    const deduped = Array.from(new Set(list)).slice(0, MAX_ALIASES_PER_SONG);
    if (deduped.length > 0) {
      out[key] = deduped;
      count += 1;
    }
  }
  return out;
}

function readCustomFromStorage(): Record<string, string[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CUSTOM_ALIASES_STORAGE_KEY);
    if (!raw) return {};
    return sanitizeAliasesRecord(JSON.parse(raw));
  } catch {
    return {};
  }
}

function writeCustomToStorage(map: Record<string, string[]>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CUSTOM_ALIASES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function notify(): void {
  const snap = { ...getAllCustomSongAliases() };
  for (const fn of listeners) fn(snap);
}

export function getAllCustomSongAliases(): Record<string, string[]> {
  if (!customCache) customCache = readCustomFromStorage();
  return customCache;
}

export function getCustomAliasesForSong(title: string): string[] {
  const key = normalizeSongTitle(title);
  return getAllCustomSongAliases()[key] || [];
}

export function addCustomSongAlias(title: string, aliasRaw: string): string[] {
  const key = normalizeSongTitle(title);
  const clean = aliasRaw.trim().slice(0, MAX_ALIAS_LENGTH);
  if (!key || !clean) return getCustomAliasesForSong(title);
  const next = { ...getAllCustomSongAliases() };
  const current = next[key] || [];
  if (current.some((a) => a.toLowerCase() === clean.toLowerCase())) {
    return current;
  }
  if (!(key in next) && Object.keys(next).length >= MAX_CUSTOM_SONGS) {
    const oldest = Object.keys(next)[0];
    if (oldest) delete next[oldest];
  }
  next[key] = [...current, clean].slice(0, MAX_ALIASES_PER_SONG);
  customCache = next;
  writeCustomToStorage(next);
  notify();
  return next[key];
}

export function removeCustomSongAlias(title: string, aliasToRemove: string): string[] {
  const key = normalizeSongTitle(title);
  const next = { ...getAllCustomSongAliases() };
  const filtered = (next[key] || []).filter((a) => a !== aliasToRemove);
  if (filtered.length > 0) next[key] = filtered;
  else delete next[key];
  customCache = next;
  writeCustomToStorage(next);
  notify();
  return filtered;
}

export function replaceAllCustomSongAliases(raw: unknown): void {
  customCache = sanitizeAliasesRecord(raw);
  writeCustomToStorage(customCache);
  notify();
}

export function getCuratedAliasesForSong(title: string): string[] {
  const key = normalizeSongTitle(title);
  return CURATED_ALIAS_MAP.get(key) || [];
}

/**
 * Returns lowercase search terms (kana->romaji + curated aliases + user custom nicknames)
 * to append into the song search haystack.
 */
export function buildSongAliasSearchText(
  title: string,
  artist?: string,
  customAliasMap?: Record<string, string[]>
): string {
  const parts: string[] = [];
  const romajiTitle = kanaToRomaji(title);
  if (romajiTitle) parts.push(romajiTitle);
  if (artist) {
    const romajiArtist = kanaToRomaji(artist);
    if (romajiArtist) parts.push(romajiArtist);
  }
  const key = normalizeSongTitle(title);
  const curated = CURATED_ALIAS_MAP.get(key);
  if (curated && curated.length > 0) {
    parts.push(...curated);
  }
  const custom = (customAliasMap ?? getAllCustomSongAliases())[key];
  if (custom && custom.length > 0) {
    parts.push(...custom.map((a) => a.toLowerCase()));
  }
  return parts.join(' ');
}

export function useCustomSongAliases() {
  const [aliases, setAliases] = useState<Record<string, string[]>>(() => ({
    ...getAllCustomSongAliases(),
  }));

  useEffect(() => {
    const listener: Listener = (next) => setAliases(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return {
    aliases,
    getForSong: (title: string) => aliases[normalizeSongTitle(title)] || [],
    add: addCustomSongAlias,
    remove: removeCustomSongAlias,
  };
}
