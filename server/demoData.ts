import type {
  AlbumData,
  ChartType,
  CircleData,
  ClearRank,
  CollectionItem,
  Difficulty,
  DifficultyIndex,
  EventsData,
  FcStatus,
  FriendItem,
  FsStatus,
  GameOptionsData,
  PlayerProfile,
  PlayRecord,
  RatingBreakdown,
  RivalComparisonEntry,
  ShopData,
  SongDetailInfo,
  SongScore,
  TourMemberFormationData,
} from '../src/types/maimai.js';
import { enrichPlayRecord, enrichSongScore, getCatalogChartTotals } from './songCatalog.js';

function rankFrom(ach: number): ClearRank {
  if (ach >= 100.5) return 'SSS+';
  if (ach >= 100.0) return 'SSS';
  if (ach >= 99.5) return 'SS+';
  if (ach >= 99.0) return 'SS';
  if (ach >= 98.0) return 'S+';
  if (ach >= 97.0) return 'S';
  if (ach >= 94.0) return 'AAA';
  if (ach >= 90.0) return 'AA';
  return 'A';
}

function calcRating(lv: number, ach: number, fc?: FcStatus): number {
  if (lv <= 0 || ach <= 0) return 0;
  const capped = Math.min(ach, 100.5);
  let factor = 13.6;
  if (ach >= 100.5) factor = 22.4;
  else if (ach >= 100.0) factor = 21.6;
  else if (ach >= 99.5) factor = 21.1;
  else if (ach >= 99.0) factor = 20.8;
  else if (ach >= 98.0) factor = 20.3;
  else if (ach >= 97.0) factor = 20.0;
  else if (ach >= 94.0) factor = 16.8;
  else if (ach >= 90.0) factor = 15.2;
  const base = Math.floor((lv * factor * capped) / 100);
  const apBonus = fc === 'AP' || fc === 'AP+' ? 1 : 0;
  return base > 0 ? base + apBonus : 0;
}

interface RawSeedSong {
  title: string;
  artist: string;
  genre: string;
  difficulty: Difficulty;
  diffIndex: DifficultyIndex;
  chartType: ChartType;
  utageType?: string;
  level: string;
  levelValue: number;
  achievement: number;
  fc: FcStatus;
  fs: FsStatus;
  dxRatio: number;
  dxMax: number;
  isNew: boolean;
}

// Real songs from the current MAGiCAL / CiRCLE+ era (exact titles matching arcade-songs.zetaraku.dev)
const RAW_NEW_SONGS: RawSeedSong[] = [
  { title: '魔法仕掛けのファンタジア', artist: 'igel', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14+', levelValue: 14.8, achievement: 100.6214, fc: 'FC+', fs: 'FS+', dxRatio: 0.942, dxMax: 3210, isNew: true },
  { title: 'OV3RCLOCK', artist: 'Alicemetix', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14+', levelValue: 14.8, achievement: 100.5422, fc: 'FC', fs: '', dxRatio: 0.92, dxMax: 2985, isNew: true },
  { title: 'Antikythera [Vocal Version]', artist: 'technoplanet feat. 木下珠子', genre: 'GAME & VARIETY', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.5, achievement: 100.7819, fc: 'AP', fs: 'FDX', dxRatio: 0.96, dxMax: 2742, isNew: true },
  { title: 'XODUS', artist: 'DJ Myosuke & Gram', genre: 'GAME & VARIETY', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.4, achievement: 100.6105, fc: 'FC+', fs: 'FS', dxRatio: 0.915, dxMax: 2880, isNew: true },
  { title: 'RE!NCARN4T10N', artist: 'xi', genre: 'GAME & VARIETY', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.3, achievement: 100.8924, fc: 'AP+', fs: 'FDX', dxRatio: 0.975, dxMax: 2490, isNew: true },
  { title: '＼ﾕｰﾓｱ／ feat. 結月ゆかり', artist: '背面８回宙返り', genre: 'niconico & VOCALOID', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.3, achievement: 100.5112, fc: 'FC', fs: '', dxRatio: 0.905, dxMax: 2310, isNew: true },
  { title: 'Unfollow', artist: 'Maozon feat. MOMONADY', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.2, achievement: 100.7450, fc: 'AP', fs: 'FS+', dxRatio: 0.952, dxMax: 2150, isNew: true },
  { title: 'Asthenosphere', artist: '溝口ゆうま（Yuma.Mizo） feat. 大瀬良あい', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13+', levelValue: 13.9, achievement: 100.8120, fc: 'AP', fs: 'FDX', dxRatio: 0.962, dxMax: 2205, isNew: true },
  { title: 'Crossfire', artist: 'Blacklolita', genre: 'GAME & VARIETY', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13+', levelValue: 13.9, achievement: 100.6844, fc: 'FC+', fs: '', dxRatio: 0.935, dxMax: 1920, isNew: true },
  { title: 'All Over Again', artist: 'Zekk', genre: 'GAME & VARIETY', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13+', levelValue: 13.9, achievement: 100.2810, fc: 'FC', fs: '', dxRatio: 0.89, dxMax: 2670, isNew: true },
  { title: '推活天使ビビアンちゃん (feat.マスタード＆ビートまりお)', artist: 'ファル公＆DJ Myosuke', genre: 'POPS & ANIME', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13+', levelValue: 13.9, achievement: 100.5912, fc: 'FC+', fs: 'FS', dxRatio: 0.93, dxMax: 2040, isNew: true },
  { title: 'Energy', artist: 'Ryo Nakamura', genre: 'GAME & VARIETY', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13+', levelValue: 13.8, achievement: 100.7031, fc: 'AP', fs: '', dxRatio: 0.952, dxMax: 1860, isNew: true },
  { title: '物語たる迄', artist: 'Mono. feat. るる', genre: 'niconico & VOCALOID', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13+', levelValue: 13.7, achievement: 100.5518, fc: 'FC+', fs: 'FS+', dxRatio: 0.925, dxMax: 2115, isNew: true },
  { title: 'Flare', artist: 'Aut0＆ILusMin feat.羊羊', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13+', levelValue: 13.7, achievement: 100.1942, fc: '', fs: '', dxRatio: 0.885, dxMax: 2340, isNew: true },
  { title: 'The Happycore Idol', artist: '3R2', genre: 'GAME & VARIETY', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13+', levelValue: 13.7, achievement: 100.6290, fc: 'AP', fs: '', dxRatio: 0.956, dxMax: 1995, isNew: true },
];

// 100% real iconic B35 songs matching arcade-songs.zetaraku.dev
const RAW_OLD_SONGS: RawSeedSong[] = [
  { title: 'PANDORA PARADOXXX', artist: '削除', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'STD', level: '14+', levelValue: 14.9, achievement: 100.5210, fc: 'FC', fs: '', dxRatio: 0.915, dxMax: 3360, isNew: false },
  { title: 'Xaleid◆scopiX', artist: 'xi', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14+', levelValue: 14.9, achievement: 100.6214, fc: 'FC+', fs: 'FS+', dxRatio: 0.94, dxMax: 3210, isNew: false },
  { title: 'QZKago Requiem', artist: 't+pazolite', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'STD', level: '14+', levelValue: 14.8, achievement: 100.5844, fc: 'FC+', fs: 'FS', dxRatio: 0.925, dxMax: 3120, isNew: false },
  { title: 'sølips', artist: 'rintaro soma', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14+', levelValue: 14.8, achievement: 100.3125, fc: '', fs: '', dxRatio: 0.892, dxMax: 3180, isNew: false },
  { title: 'Regulus', artist: 'xi', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14+', levelValue: 14.7, achievement: 100.6921, fc: 'FC+', fs: 'FDX', dxRatio: 0.948, dxMax: 2895, isNew: false },
  { title: '系ぎて', artist: 'rintaro soma', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14+', levelValue: 14.7, achievement: 100.5620, fc: 'FC', fs: '', dxRatio: 0.924, dxMax: 2985, isNew: false },
  { title: 'Schwarzschild', artist: 'Tsukasa', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'STD', level: '14+', levelValue: 14.6, achievement: 100.6412, fc: 'FC+', fs: 'FS+', dxRatio: 0.935, dxMax: 2790, isNew: false },
  { title: 'TEmPTaTiON', artist: 'kanone', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14+', levelValue: 14.6, achievement: 100.5789, fc: 'FC', fs: '', dxRatio: 0.922, dxMax: 2940, isNew: false },
  { title: 'Latent Kingdom', artist: 'Laur', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14+', levelValue: 14.6, achievement: 100.7819, fc: 'AP', fs: 'FDX', dxRatio: 0.96, dxMax: 2742, isNew: false },
  { title: 'raputa', artist: 'sasakure.UK × TJ.hangneil', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14+', levelValue: 14.7, achievement: 100.6105, fc: 'FC+', fs: 'FS', dxRatio: 0.918, dxMax: 2880, isNew: false },
  { title: 'World Vanquisher', artist: 'void (Mournfinale)', genre: 'ONGEKI & CHUNITHM', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.4, achievement: 100.8012, fc: 'AP', fs: 'FDX', dxRatio: 0.968, dxMax: 2820, isNew: false },
  { title: 'Garakuta Doll Play', artist: 't+pazolite', genre: 'maimai', difficulty: 'Re:MASTER', diffIndex: 4, chartType: 'STD', level: '14+', levelValue: 14.6, achievement: 100.5041, fc: 'FC', fs: '', dxRatio: 0.91, dxMax: 2640, isNew: false },
  { title: 'OUR WRENALLY', artist: 't+pazolite', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'STD', level: '14', levelValue: 14.4, achievement: 100.6650, fc: 'FC+', fs: 'FS', dxRatio: 0.941, dxMax: 2580, isNew: false },
  { title: 'Oshama Scramble!', artist: 't+pazolite', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'STD', level: '14', levelValue: 14.3, achievement: 100.7420, fc: 'AP', fs: 'FDX', dxRatio: 0.958, dxMax: 2430, isNew: false },
  { title: 'FREEDOM DiVE (tpz Overcute Remix)', artist: 'xi remixed by t+pazolite', genre: 'GAME & VARIETY', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.3, achievement: 100.6184, fc: 'FC+', fs: '', dxRatio: 0.934, dxMax: 2715, isNew: false },
  { title: 'Caliburne ～Story of the Legendary sword～', artist: 'Project Grimoire', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'STD', level: '14', levelValue: 14.2, achievement: 100.7892, fc: 'AP', fs: 'FS+', dxRatio: 0.961, dxMax: 2520, isNew: false },
  { title: 'Glorious Crown', artist: 'xi', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'STD', level: '14', levelValue: 14.3, achievement: 100.5311, fc: 'FC', fs: '', dxRatio: 0.918, dxMax: 2670, isNew: false },
  { title: 'Apollo', artist: 'TJ.hangneil', genre: 'ONGEKI & CHUNITHM', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14+', levelValue: 14.7, achievement: 100.1844, fc: '', fs: '', dxRatio: 0.885, dxMax: 3030, isNew: false },
  { title: 'Valsqotch', artist: 'Laur', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.4, achievement: 100.5122, fc: 'FC', fs: 'FS', dxRatio: 0.92, dxMax: 2655, isNew: false },
  { title: 'AMABIE', artist: 't+pazolite', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.2, achievement: 100.6420, fc: 'FC+', fs: '', dxRatio: 0.938, dxMax: 2490, isNew: false },
  { title: 'TiamaT:F minor', artist: 'Team Grimoire', genre: 'ONGEKI & CHUNITHM', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.3, achievement: 100.5610, fc: 'FC', fs: 'FS', dxRatio: 0.924, dxMax: 2850, isNew: false },
  { title: 'U&iVERSE -銀河鸞翔-', artist: 'Clean Tears', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.1, achievement: 100.8540, fc: 'AP+', fs: 'FDX', dxRatio: 0.974, dxMax: 2370, isNew: false },
  { title: 'Luminaria', artist: 'Lime', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.1, achievement: 100.7014, fc: 'AP', fs: '', dxRatio: 0.955, dxMax: 2445, isNew: false },
  { title: 'BRAIN POWER', artist: 'NOMA', genre: 'GAME & VARIETY', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.0, achievement: 100.7219, fc: 'AP', fs: 'FS+', dxRatio: 0.951, dxMax: 2295, isNew: false },
  { title: 'ナイト・オブ・ナイツ', artist: 'ビートまりお', genre: 'Touhou Project', difficulty: 'Re:MASTER', diffIndex: 4, chartType: 'STD', level: '14', levelValue: 14.1, achievement: 100.6180, fc: 'FC+', fs: 'FDX', dxRatio: 0.942, dxMax: 2385, isNew: false },
  { title: 'Bad Apple!! feat.nomico', artist: 'Alstroemeria Records', genre: 'Touhou Project', difficulty: 'Re:MASTER', diffIndex: 4, chartType: 'STD', level: '13+', levelValue: 13.9, achievement: 100.8812, fc: 'AP+', fs: 'FDX+', dxRatio: 0.981, dxMax: 2130, isNew: false },
  { title: 'Calamity Fortune', artist: 'LeaF', genre: 'Touhou Project', difficulty: 'Master', diffIndex: 3, chartType: 'STD', level: '14', levelValue: 14.2, achievement: 100.5380, fc: 'FC', fs: '', dxRatio: 0.916, dxMax: 2565, isNew: false },
  { title: 'End Time', artist: 'Cres', genre: 'GAME & VARIETY', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.0, achievement: 100.6845, fc: 'FC+', fs: 'FS', dxRatio: 0.945, dxMax: 2310, isNew: false },
  { title: 'Alea jacta est!', artist: 'BlackY', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'STD', level: '14', levelValue: 14.0, achievement: 100.6210, fc: 'FC+', fs: '', dxRatio: 0.931, dxMax: 2475, isNew: false },
  { title: 'Grievous Lady', artist: 'Team Grimoire vs Laur', genre: 'GAME & VARIETY', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.1, achievement: 100.5490, fc: 'FC', fs: 'FS', dxRatio: 0.923, dxMax: 2610, isNew: false },
  { title: 'Cyaegha', artist: 'USAO', genre: 'GAME & VARIETY', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '14', levelValue: 14.0, achievement: 100.5944, fc: 'FC+', fs: '', dxRatio: 0.932, dxMax: 2430, isNew: false },
  { title: 'ゴーストルール', artist: 'DECO*27', genre: 'niconico & VOCALOID', difficulty: 'Re:MASTER', diffIndex: 4, chartType: 'STD', level: '13+', levelValue: 13.9, achievement: 100.7610, fc: 'AP', fs: 'FDX', dxRatio: 0.96, dxMax: 2220, isNew: false },
  { title: 'ヒバナ', artist: 'DECO*27', genre: 'niconico & VOCALOID', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13+', levelValue: 13.9, achievement: 100.7125, fc: 'AP', fs: 'FS+', dxRatio: 0.954, dxMax: 2190, isNew: false },
  { title: '初音ミクの消失', artist: 'cosMo@暴走P', genre: 'niconico & VOCALOID', difficulty: 'Master', diffIndex: 3, chartType: 'STD', level: '14', levelValue: 14.1, achievement: 100.5105, fc: 'FC', fs: '', dxRatio: 0.912, dxMax: 2730, isNew: false },
  { title: 'AMAZING MIGHTYYYY!!!!', artist: 'WAiKURO', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'STD', level: '14', levelValue: 14.1, achievement: 100.5012, fc: 'FC', fs: '', dxRatio: 0.908, dxMax: 2625, isNew: false },
];

const EXTRA_LIBRARY_SONGS: RawSeedSong[] = [
  { title: 'INTERNET YAMERO', artist: 'Aiobahn feat. KOTOKO', genre: 'POPS & ANIME', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13', levelValue: 13.4, achievement: 100.7450, fc: 'AP', fs: 'FS+', dxRatio: 0.95, dxMax: 2150, isNew: false },
  { title: 'メズマライザー', artist: 'サツキ', genre: 'niconico & VOCALOID', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13+', levelValue: 13.7, achievement: 100.8120, fc: 'AP', fs: 'FDX', dxRatio: 0.962, dxMax: 2205, isNew: false },
  { title: 'M@GICAL☆CURE! LOVE ♥ SHOT!', artist: 'SAWTOWNE', genre: 'niconico & VOCALOID', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13+', levelValue: 13.6, achievement: 100.6210, fc: 'FC+', fs: 'FS', dxRatio: 0.936, dxMax: 2040, isNew: false },
  { title: 'きゅうくらりん', artist: 'いよわ', genre: 'niconico & VOCALOID', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13', levelValue: 13.3, achievement: 100.7031, fc: 'AP', fs: '', dxRatio: 0.952, dxMax: 1860, isNew: false },
  { title: 'アイドル', artist: 'YOASOBI', genre: 'POPS & ANIME', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13', levelValue: 13.2, achievement: 100.5518, fc: 'FC+', fs: 'FS+', dxRatio: 0.925, dxMax: 2115, isNew: false },
  { title: 'Altale', artist: '削除', genre: 'GAME & VARIETY', difficulty: 'Master', diffIndex: 3, chartType: 'STD', level: '13+', levelValue: 13.8, achievement: 100.8321, fc: 'AP+', fs: 'FDX', dxRatio: 0.976, dxMax: 1980, isNew: false },
  { title: 'Last Samurai', artist: 'USAO', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13+', levelValue: 13.8, achievement: 100.6912, fc: 'FC+', fs: 'FS', dxRatio: 0.946, dxMax: 2250, isNew: false },
  { title: 'Contrapasso -paradiso-', artist: 't+pazolite', genre: 'maimai', difficulty: 'Master', diffIndex: 3, chartType: 'STD', level: '13+', levelValue: 13.8, achievement: 100.6425, fc: 'FC+', fs: '', dxRatio: 0.938, dxMax: 2340, isNew: false },
  { title: 'U.S.A.', artist: 'DA PUMP', genre: 'POPS & ANIME', difficulty: 'Expert', diffIndex: 2, chartType: 'STD', level: '10+', levelValue: 10.7, achievement: 100.9120, fc: 'AP+', fs: 'FDX+', dxRatio: 0.985, dxMax: 1420, isNew: false },
  { title: 'ばかみたい【Taxi Driver Edition】', artist: '桐生一馬(黒田崇矢)', genre: 'GAME & VARIETY', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '12', levelValue: 12.2, achievement: 100.8410, fc: 'AP', fs: 'FS+', dxRatio: 0.964, dxMax: 1590, isNew: false },
  { title: '夜に駆ける', artist: 'YOASOBI', genre: 'POPS & ANIME', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '12+', levelValue: 12.8, achievement: 100.6215, fc: 'FC+', fs: 'FS', dxRatio: 0.94, dxMax: 1845, isNew: false },
  { title: '千本桜', artist: '黒うさP', genre: 'niconico & VOCALOID', difficulty: 'Master', diffIndex: 3, chartType: 'STD', level: '12+', levelValue: 12.7, achievement: 100.7810, fc: 'AP', fs: 'FDX', dxRatio: 0.962, dxMax: 1710, isNew: false },
  { title: 'KING', artist: 'Kanaria', genre: 'niconico & VOCALOID', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '13', levelValue: 13.2, achievement: 100.6512, fc: 'FC+', fs: 'FS', dxRatio: 0.944, dxMax: 1755, isNew: false },
  { title: 'ヴァンパイア', artist: 'DECO*27', genre: 'niconico & VOCALOID', difficulty: 'Master', diffIndex: 3, chartType: 'DX', level: '12+', levelValue: 12.9, achievement: 100.7420, fc: 'AP', fs: '', dxRatio: 0.955, dxMax: 1680, isNew: false },
  { title: 'PANDORA PARADOXXX', artist: '削除', genre: 'maimai', difficulty: 'Re:MASTER', diffIndex: 4, chartType: 'STD', level: '15', levelValue: 15.0, achievement: 98.4210, fc: '', fs: '', dxRatio: 0.84, dxMax: 3690, isNew: false },
  { title: 'QZKago Requiem', artist: 't+pazolite', genre: 'maimai', difficulty: 'Re:MASTER', diffIndex: 4, chartType: 'STD', level: '15', levelValue: 15.0, achievement: 99.1844, fc: '', fs: '', dxRatio: 0.865, dxMax: 3540, isNew: false },
  { title: '系ぎて', artist: 'rintaro soma', genre: 'maimai', difficulty: 'Re:MASTER', diffIndex: 4, chartType: 'DX', level: '15', levelValue: 15.0, achievement: 99.6412, fc: '', fs: '', dxRatio: 0.882, dxMax: 3420, isNew: false },
  { title: 'Xaleid◆scopiX', artist: 'xi', genre: 'maimai', difficulty: 'Expert', diffIndex: 2, chartType: 'DX', level: '13+', levelValue: 13.8, achievement: 100.7204, fc: 'AP', fs: 'FDX', dxRatio: 0.96, dxMax: 2145, isNew: false },
  { title: 'Latent Kingdom', artist: 'Laur', genre: 'maimai', difficulty: 'Expert', diffIndex: 2, chartType: 'DX', level: '12+', levelValue: 12.9, achievement: 100.8120, fc: 'AP', fs: '', dxRatio: 0.968, dxMax: 1890, isNew: false },
  { title: 'メズマライザー', artist: 'サツキ', genre: 'niconico & VOCALOID', difficulty: 'Expert', diffIndex: 2, chartType: 'DX', level: '11+', levelValue: 11.7, achievement: 100.8410, fc: 'AP', fs: 'FS+', dxRatio: 0.971, dxMax: 1545, isNew: false },
  { title: 'Bad Apple!! feat.nomico', artist: 'Alstroemeria Records', genre: 'Touhou Project', difficulty: 'Advanced', diffIndex: 1, chartType: 'STD', level: '7', levelValue: 7.0, achievement: 100.9410, fc: 'AP+', fs: '', dxRatio: 0.988, dxMax: 990, isNew: false },
  { title: 'アイドル', artist: 'YOASOBI', genre: 'POPS & ANIME', difficulty: 'Basic', diffIndex: 0, chartType: 'DX', level: '4', levelValue: 4.0, achievement: 100.9920, fc: 'AP+', fs: '', dxRatio: 0.995, dxMax: 690, isNew: false },
  { title: '[音]にっこり^^調査隊のテーマ', artist: 'ワンダフル☆オポチュニティ！', genre: 'UTAGE', difficulty: 'Master', diffIndex: 3, chartType: 'UTAGE', utageType: '音', level: '14?', levelValue: 14.0, achievement: 100.4120, fc: 'FC', fs: '', dxRatio: 0.918, dxMax: 2400, isNew: false },
  { title: '[奏]give it up to you', artist: 'bitter flavor', genre: 'UTAGE', difficulty: 'Master', diffIndex: 3, chartType: 'UTAGE', utageType: '奏', level: '13?', levelValue: 13.0, achievement: 199.8450, fc: 'FC+', fs: 'FDX', dxRatio: 0.944, dxMax: 2100, isNew: false },
];

function hydrateSong(seed: RawSeedSong, idx: number): SongScore {
  const pct = seed.dxRatio * 100;
  const dxStars = pct >= 97 ? 5 : pct >= 95 ? 4 : pct >= 93 ? 3 : pct >= 90 ? 2 : pct >= 85 ? 1 : 0;
  const base: SongScore = {
    id: `${seed.isNew ? 'new' : 'old'}-${idx}-${seed.diffIndex}-${seed.chartType}`,
    title: seed.title,
    artist: seed.artist,
    genre: seed.genre,
    difficulty: seed.difficulty,
    diffIndex: seed.diffIndex,
    chartType: seed.chartType,
    ...(seed.utageType ? { utageType: seed.utageType } : {}),
    level: seed.level,
    levelValue: seed.levelValue,
    achievement: seed.achievement,
    rank: rankFrom(seed.achievement),
    fc: seed.fc,
    fs: seed.fs,
    dxScore: Math.round(seed.dxMax * seed.dxRatio),
    dxScoreMax: seed.dxMax,
    dxStars,
    rating: seed.chartType === 'UTAGE' ? 0 : calcRating(seed.levelValue, seed.achievement, seed.fc),
    isNew: seed.isNew,
    idx: `demo-song-${idx}`,
  };
  const enriched = enrichSongScore(base);
  return {
    ...enriched,
    dxScore: Math.round((enriched.dxScoreMax || seed.dxMax) * seed.dxRatio),
  };
}

export function buildDemoRatingBreakdown(): RatingBreakdown {
  const newSongs = RAW_NEW_SONGS.map((s, i) => hydrateSong(s, i)).sort(
    (a, b) => b.rating - a.rating
  );
  const oldSongs = RAW_OLD_SONGS.map((s, i) => hydrateSong(s, i + 100)).sort(
    (a, b) => b.rating - a.rating
  );
  const newTotal = newSongs.reduce((a, b) => a + b.rating, 0);
  const oldTotal = oldSongs.reduce((a, b) => a + b.rating, 0);

  return {
    totalRating: newTotal + oldTotal,
    newTotal,
    oldTotal,
    newAvg: Math.round(newTotal / newSongs.length),
    oldAvg: Math.round(oldTotal / oldSongs.length),
    newFloor: Math.min(...newSongs.map((s) => s.rating)),
    oldFloor: Math.min(...oldSongs.map((s) => s.rating)),
    newSongs,
    oldSongs,
    source: 'demo',
  };
}

export function buildDemoAllSongs(): SongScore[] {
  const b = buildDemoRatingBreakdown();
  const extras = EXTRA_LIBRARY_SONGS.map((s, i) => hydrateSong(s, i + 300));
  return [...b.newSongs, ...b.oldSongs, ...extras];
}

export function buildDemoSongDetail(
  idx: string,
  favoriteTitles: Set<string>,
  titleHint?: string
): SongDetailInfo {
  const all = buildDemoAllSongs();
  const matched =
    all.find((s) => s.idx === idx) ||
    (titleHint ? all.find((s) => s.title === titleHint) : undefined);
  const title = matched?.title || titleHint || 'Demo Song';
  const seed = Array.from(title).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const playCountsByDifficulty: Partial<Record<Difficulty, number>> = {
    Expert: (seed % 7) + 1,
    Master: ((seed * 3) % 24) + 4,
  };
  if (matched?.difficulty === 'Re:MASTER' || seed % 4 === 0) {
    playCountsByDifficulty['Re:MASTER'] = ((seed * 5) % 12) + 2;
  }
  if (matched?.difficulty === 'Basic') {
    playCountsByDifficulty.Basic = (seed % 4) + 1;
  } else if (matched?.difficulty === 'Advanced') {
    playCountsByDifficulty.Advanced = (seed % 5) + 1;
  }
  const totalPlayCount = Object.values(playCountsByDifficulty).reduce((a, b) => a + (b || 0), 0);
  const targetChartType = matched?.chartType || 'DX';
  const scoresByDifficulty: NonNullable<SongDetailInfo['scoresByDifficulty']> = {};
  const lastPlayedByDifficulty: Partial<Record<Difficulty, string>> = {};
  const diffDayOffset: Record<Difficulty, number> = {
    Basic: 14,
    Advanced: 10,
    Expert: 4,
    Master: 0,
    'Re:MASTER': 2,
  };
  let newestMs = -1;
  let newestLastPlayed = '2026/12/05 14:20';

  for (const diff of Object.keys(playCountsByDifficulty) as Difficulty[]) {
    const dt = new Date(Date.UTC(2026, 11, 5 - diffDayOffset[diff], 14, (20 + (seed % 35)) % 60));
    const ts = `${dt.getUTCFullYear()}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}/${String(dt.getUTCDate()).padStart(2, '0')} ${String(dt.getUTCHours()).padStart(2, '0')}:${String(dt.getUTCMinutes()).padStart(2, '0')}`;
    lastPlayedByDifficulty[diff] = ts;
    if (dt.getTime() > newestMs) {
      newestMs = dt.getTime();
      newestLastPlayed = ts;
    }

    const existing = all.find(
      (s) => s.title === title && s.chartType === targetChartType && s.difficulty === diff
    );
    if (existing) {
      scoresByDifficulty[diff] = {
        achievement: existing.achievement,
        dxScore: existing.dxScore,
        dxScoreMax: existing.dxScoreMax,
        fc: existing.fc,
        fs: existing.fs,
        dxStars: existing.dxStars,
        level: existing.level,
      };
    } else {
      const offset = diff === 'Basic' ? 0.45 : diff === 'Advanced' ? 0.35 : diff === 'Expert' ? 0.18 : 0.05;
      const ach = Number(
        Math.min(100.85, Math.max(98.2, (matched?.achievement ?? 100.1) + offset - ((seed % 17) * 0.02))).toFixed(4)
      );
      scoresByDifficulty[diff] = {
        achievement: ach,
        dxScore: 1480 + (seed % 180),
        dxScoreMax: 1650 + (seed % 180),
        fc: ach >= 100.4 ? 'FC+' : ach >= 99.8 ? 'FC' : '',
        fs: '',
        dxStars: ach >= 100.4 ? 3 : 2,
      };
    }
  }

  return {
    source: 'demo',
    idx,
    title,
    chartType: targetChartType,
    playCountsByDifficulty,
    lastPlayedByDifficulty,
    scoresByDifficulty,
    totalPlayCount,
    lastPlayedAt: newestLastPlayed,
    isFavorite: favoriteTitles.has(title.toLowerCase()),
    canToggleFavorite: true,
  };
}

export function buildDemoProfile(): PlayerProfile {
  const b = buildDemoRatingBreakdown();
  return {
    name: 'SKY☆RUNNER',
    rating: b.totalRating,
    maxRating: b.totalRating + 14,
    title: 'MAGiCAL RAINBOW VOYAGER',
    titleRarity: 'Rainbow',
    courseRank: 'True 10th Dan',
    classRank: 'SS2',
    starCount: 2847,
    playCount: 1428,
    currentVersionPlays: 186,
    friendCode: '804291736512048',
    partnerName: 'Salt (MAGiCAL ver.)',
    lastPlayedAt: '2026/12/05 14:42',
    source: 'demo',
    clearSummary: {
      sssPlus: 412,
      sss: 628,
      ssPlus: 794,
      ss: 910,
      sPlus: 1024,
      s: 1148,
      apPlus: 48,
      ap: 136,
      fcPlus: 382,
      fc: 594,
      fdxPlus: 24,
      fdx: 118,
      fsPlus: 264,
      fs: 430,
      totalCharts: getCatalogChartTotals('intl').All || 6840,
      chartTotals: getCatalogChartTotals('intl'),
    },
  };
}

export function buildDemoRecords(): PlayRecord[] {
  const all = buildDemoAllSongs();
  const picks = [...all.slice(0, 8), ...all.slice(15, 23), ...all.slice(50, 58)];

  return picks.map((song, idx) => {
    const hour = Math.max(10, 14 - Math.floor(idx / 4));
    const minute = String(56 - ((idx * 7) % 52)).padStart(2, '0');
    const day = idx < 12 ? '05' : '04';

    const counts = song.noteCounts;
    const totalNotes = counts?.total || Math.round(song.dxScoreMax / 3);
    const tapTotal = counts?.tap ?? Math.round(totalNotes * 0.52);
    const holdTotal = counts?.hold ?? Math.round(totalNotes * 0.14);
    const slideTotal = counts?.slide ?? Math.round(totalNotes * 0.18);
    const touchTotal = counts?.touch ?? (song.chartType === 'DX' ? Math.round(totalNotes * 0.1) : 0);
    const breakTotal = counts?.break ?? Math.max(8, totalNotes - tapTotal - holdTotal - slideTotal - touchTotal);

    const missCount = song.fc ? 0 : Math.min(tapTotal, (idx % 3) + 1);
    const greatCount =
      song.fc === 'AP' || song.fc === 'AP+' ? 0 : Math.min(tapTotal - missCount, (idx % 9) + 2);
    const tapCrit = Math.max(0, Math.round((tapTotal - greatCount - missCount) * 0.88));
    const tapPerf = Math.max(0, tapTotal - tapCrit - greatCount - missCount);
    const breakCrit = Math.round(breakTotal * 0.86);
    const breakPerf = Math.max(0, breakTotal - breakCrit);

    // Derive exact DX achievement from the demo judgements (assume half 2550 / half 2500 on Break PERF)
    const demoBaseTotal =
      500 * (tapTotal + touchTotal) + 1000 * holdTotal + 1500 * slideTotal + 2500 * breakTotal;
    const demoNonBreakLoss =
      demoBaseTotal > 0 ? ((greatCount * 100 + missCount * 500) / demoBaseTotal) * 100 : 0;
    const break2550Count = Math.ceil(breakPerf / 2);
    const break2500Count = breakPerf - break2550Count;
    const demoBreakLoss =
      breakTotal > 0 ? (break2550Count * 0.25 + break2500Count * 0.5) / breakTotal : 0;
    const demoAchievement =
      demoBaseTotal > 0
        ? Number(((breakTotal > 0 ? 101 : 100) - demoNonBreakLoss - demoBreakLoss).toFixed(4))
        : song.achievement;

    const baseRecord: PlayRecord = {
      id: `demo-rec-${idx}`,
      idx: String(idx),
      trackNumber: 4 - (idx % 4),
      playedAt: `2026/12/${day} ${String(hour).padStart(2, '0')}:${minute}`,
      title: song.title,
      difficulty: song.difficulty,
      diffIndex: song.diffIndex,
      chartType: song.chartType,
      level: song.level,
      levelValue: song.levelValue,
      achievement: demoAchievement,
      isNewRecord: idx % 3 === 0,
      rank: rankFrom(demoAchievement),
      fc: song.fc,
      fs: song.fs,
      dxScore: song.dxScore,
      dxScoreMax: song.dxScoreMax,
      dxStars: song.dxStars,
      rating: calcRating(song.levelValue, demoAchievement, song.fc),
      ratingDelta: idx === 0 ? 6 : idx === 3 ? 4 : idx === 6 ? 2 : 0,
      maxCombo: `${totalNotes - missCount} / ${totalNotes}`,
      maxSync: song.fs ? `${Math.round(totalNotes * 0.98)} / ${totalNotes}` : undefined,
      fastCount: 11 + (idx % 14),
      lateCount: 8 + ((idx * 3) % 13),
      notesDesigner: song.noteDesigner,
      matchedPlayers: song.fs ? ['KAZE★DX'] : undefined,
      judgements: [
        { type: 'Tap', critical: tapCrit, perfect: tapPerf, great: greatCount, good: 0, miss: missCount },
        {
          type: 'Hold',
          critical: Math.round(holdTotal * 0.92),
          perfect: holdTotal - Math.round(holdTotal * 0.92),
          great: 0,
          good: 0,
          miss: 0,
        },
        {
          type: 'Slide',
          critical: Math.round(slideTotal * 0.94),
          perfect: slideTotal - Math.round(slideTotal * 0.94),
          great: 0,
          good: 0,
          miss: 0,
        },
        {
          type: 'Touch',
          critical: Math.round(touchTotal * 0.95),
          perfect: touchTotal - Math.round(touchTotal * 0.95),
          great: 0,
          good: 0,
          miss: 0,
        },
        {
          type: 'Break',
          critical: breakCrit,
          perfect: breakPerf,
          great: 0,
          good: 0,
          miss: 0,
        },
      ],
    };

    return enrichPlayRecord(baseRecord);
  });
}

export function buildDemoFriends(): FriendItem[] {
  const totalRating = buildDemoRatingBreakdown().totalRating;
  return [
    {
      id: 'f-1',
      idx: 'f-1',
      name: 'KAZE★DX',
      rating: totalRating + 246,
      title: 'maimai ALL PERFECT MASTER',
      titleRarity: 'Rainbow',
      courseRank: 'Legend',
      classRank: 'SSS1',
      isFavorite: true,
      lastLogin: 'Today 13:18',
      vsWins: 42,
      vsLosses: 51,
    },
    {
      id: 'f-2',
      idx: 'f-2',
      name: 'MIRA♪CiRCLE',
      rating: totalRating - 182,
      title: 'CiRCLE PLUS CHALLENGER',
      titleRarity: 'Gold',
      courseRank: 'True 9th Dan',
      classRank: 'S4',
      isFavorite: true,
      lastLogin: 'Today 11:05',
      vsWins: 64,
      vsLosses: 29,
    },
    {
      id: 'f-3',
      idx: 'f-3',
      name: 'REN_TAPSLIDE',
      rating: totalRating - 620,
      title: 'Full Sync DX Collector',
      titleRarity: 'Silver',
      courseRank: 'True 7th Dan',
      classRank: 'A2',
      isFavorite: false,
      lastLogin: 'Yesterday',
      vsWins: 31,
      vsLosses: 14,
    },
    {
      id: 'f-4',
      idx: 'f-4',
      name: 'SORA.WAVE',
      rating: totalRating + 68,
      title: 'PANDORA BOX OPENER',
      titleRarity: 'Rainbow',
      courseRank: 'True 10th Dan',
      classRank: 'SS3',
      isFavorite: true,
      lastLogin: '2 days ago',
      vsWins: 27,
      vsLosses: 28,
    },
    {
      id: 'f-5',
      idx: 'f-5',
      name: 'YUKI_MIKU39',
      rating: 14210,
      title: 'VOCALOID Rhythm Fan',
      titleRarity: 'Gold',
      courseRank: '8th Dan',
      classRank: 'A5',
      isFavorite: false,
      lastLogin: '4 days ago',
      vsWins: 19,
      vsLosses: 6,
    },
  ];
}

export function buildDemoFriendVs(
  friendIdx: string,
  diffIndex: DifficultyIndex = 3
): RivalComparisonEntry[] {
  const all = buildDemoAllSongs().filter((s) => s.chartType !== 'UTAGE' && s.diffIndex === diffIndex);
  const seed = Array.from(friendIdx || 'f-1').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const bias = friendIdx === 'f-1' ? 0.14 : friendIdx === 'f-4' ? 0.02 : -0.22;

  return all.map((song, idx) => {
    const jitter = (((seed + idx * 37) % 100) - 48) / 100; // -0.48% to +0.51%
    const rivalRaw = Math.min(100.9999, Math.max(94.0, song.achievement + bias + jitter));
    const rivalAch = (idx + seed) % 11 === 0 ? null : Number(rivalRaw.toFixed(4));
    const myAch = song.achievement;
    let outcome: RivalComparisonEntry['outcome'];
    let diff: number | null = null;
    if (rivalAch !== null) {
      diff = Number((myAch - rivalAch).toFixed(4));
      outcome = Math.abs(diff) < 0.00005 ? 'draw' : diff > 0 ? 'win' : 'lose';
    } else {
      outcome = 'only-me';
    }
    return {
      id: `demo-vs-${friendIdx}-${diffIndex}-${idx}`,
      title: song.title,
      genre: song.genre,
      difficulty: song.difficulty,
      chartType: song.chartType,
      level: song.level,
      levelValue: song.levelValue,
      myAchievement: myAch,
      rivalAchievement: rivalAch,
      diff,
      outcome,
      jacketUrl: song.jacketUrl,
    };
  });
}

export const DEMO_COLLECTIONS: CollectionItem[] = [
  { id: 'c-1', category: 'Title', name: 'MAGiCAL RAINBOW VOYAGER', description: 'Achieve Rainbow DX Rating (15,000+) during the MAGiCAL season.', rarity: 'Rainbow', equipped: true, unlocked: true },
  { id: 'c-2', category: 'Title', name: 'PANDORA PARADOXXX Conqueror', description: 'Clear PANDORA PARADOXXX on MASTER difficulty with S rank or above.', rarity: 'Gold', unlocked: true },
  { id: 'c-3', category: 'Title', name: 'Slide Architect', description: 'Earn Full Combo+ on 250 MASTER charts.', rarity: 'Silver', unlocked: true },
  { id: 'c-4', category: 'Title', name: 'ALL PERFECT Perfectionist', description: 'Reach 100 ALL PERFECT clears across Expert/Master.', rarity: 'Rainbow', unlocked: true },
  { id: 'c-14', category: 'Title', name: 'First Steps on the Circle', description: 'Complete your first 10 credits on arcade cabinets.', rarity: 'Bronze', unlocked: true },
  { id: 'c-15', category: 'Title', name: 'Rhythm Traveler', description: 'Travel 100 km in any Chiho area.', rarity: 'Normal', unlocked: true },
  { id: 'c-5', category: 'Icon', name: 'Salt (MAGiCAL Sky ver.)', description: 'Partner collection icon from the Sky Prism Chihou.', rarity: 'Gold', equipped: true, unlocked: true },
  { id: 'c-6', category: 'Icon', name: 'Ras (Starlight ver.)', description: 'Unlocked at 1,000 total play count milestone.', rarity: 'Rainbow', unlocked: true },
  { id: 'c-7', category: 'Icon', name: 'Shama (Arcade Jacket)', description: 'Stamp card bonus icon.', rarity: 'Silver', unlocked: true },
  { id: 'c-8', category: 'Nameplate', name: '舞舞 Extreme Prism', description: 'Clear all PRiSM version MASTER charts with SSS.', rarity: 'Rainbow', equipped: true, unlocked: true },
  { id: 'c-9', category: 'Nameplate', name: '真将 (BUDDiES Gold)', description: 'Clear all BUDDiES charts with SSS on MASTER.', rarity: 'Gold', unlocked: true },
  { id: 'c-10', category: 'Nameplate', name: '極 (Classic Clear)', description: 'Full Combo all charts in the Classic folder.', rarity: 'Silver', unlocked: true },
  { id: 'c-11', category: 'Frame', name: 'Prism Aurora Horizon', description: 'Dynamic pastel rainbow sky frame.', rarity: 'Rainbow', equipped: true, unlocked: true },
  { id: 'c-12', category: 'Frame', name: 'Neon Arcade Midnight', description: 'Deep indigo frame inspired by night arcade sessions.', rarity: 'Gold', unlocked: true },
  { id: 'c-13', category: 'Partner', name: 'Salt (MAGiCAL)', description: 'Partner character with MAGiCAL voice lines & area bonus.', rarity: 'Rainbow', equipped: true, unlocked: true },
  { id: 'tm-1', category: 'Tour Member', name: 'Salt (MAGiCAL)', description: 'Lv.120 • ★5', rarity: 'Rainbow', level: 120, awakening: 5, equipped: true, unlocked: true },
  { id: 'tm-2', category: 'Tour Member', name: 'Ras (Starlight)', description: 'Lv.105 • ★4', rarity: 'Gold', level: 105, awakening: 4, equipped: true, unlocked: true },
  { id: 'tm-3', category: 'Tour Member', name: 'Shama (CiRCLE)', description: 'Lv.99 • ★4', rarity: 'Gold', level: 99, awakening: 4, equipped: true, unlocked: true },
  { id: 'tm-4', category: 'Tour Member', name: 'Milk (PRiSM)', description: 'Lv.85 • ★3', rarity: 'Silver', level: 85, awakening: 3, equipped: true, unlocked: true },
  { id: 'tm-5', category: 'Tour Member', name: 'Otohime (Sky)', description: 'Lv.80 • ★3', rarity: 'Silver', level: 80, awakening: 3, equipped: true, unlocked: true },
  { id: 'tm-6', category: 'Tour Member', name: 'Chiffon (BUDDiES)', description: 'Lv.64 • ★2', rarity: 'Bronze', level: 64, awakening: 2, equipped: false, unlocked: true },
  { id: 'tm-7', category: 'Tour Member', name: 'Acid (FESTiVAL)', description: 'Lv.52 • ★2', rarity: 'Bronze', level: 52, awakening: 2, equipped: false, unlocked: true },
  { id: 'tm-8', category: 'Tour Member', name: 'Derakkuma (Classic)', description: 'Lv.45 • ★1', rarity: 'Normal', level: 45, awakening: 1, equipped: false, unlocked: true },
];

export const DEMO_TOUR_MEMBERS: TourMemberFormationData = {
  currentFormation: DEMO_COLLECTIONS.filter((c) => c.category === 'Tour Member').slice(0, 5),
  presets: [
    {
      id: 'preset-1',
      presetNumber: 1,
      label: 'Formation 1',
      active: true,
      members: DEMO_COLLECTIONS.filter((c) => c.category === 'Tour Member').slice(0, 5),
    },
    {
      id: 'preset-2',
      presetNumber: 2,
      label: 'Formation 2',
      active: false,
      members: [
        DEMO_COLLECTIONS.find((c) => c.id === 'tm-1')!,
        DEMO_COLLECTIONS.find((c) => c.id === 'tm-6')!,
        DEMO_COLLECTIONS.find((c) => c.id === 'tm-7')!,
        DEMO_COLLECTIONS.find((c) => c.id === 'tm-8')!,
        DEMO_COLLECTIONS.find((c) => c.id === 'tm-3')!,
      ],
    },
    {
      id: 'preset-3',
      presetNumber: 3,
      label: 'Formation 3',
      active: false,
      members: [
        DEMO_COLLECTIONS.find((c) => c.id === 'tm-2')!,
        DEMO_COLLECTIONS.find((c) => c.id === 'tm-4')!,
        DEMO_COLLECTIONS.find((c) => c.id === 'tm-5')!,
        DEMO_COLLECTIONS.find((c) => c.id === 'tm-6')!,
        DEMO_COLLECTIONS.find((c) => c.id === 'tm-8')!,
      ],
    },
  ],
};

export const DEMO_EVENTS: EventsData = {
  source: 'demo',
  upstreamRoutes: [
    '/maimai-mobile/map/',
    '/maimai-mobile/home/mission/',
    '/maimai-mobile/playerData/stamp/',
    '/maimai-mobile/ranking/',
  ],
  maiMiles: 14850,
  missions: [
    { id: 'm-1', category: 'Login', title: 'Play at an arcade cabinet on 3 different days this week', progress: 2, goal: 3, rewardMiles: 500, cleared: false, period: 'Ends Sun 23:59' },
    { id: 'm-2', category: 'Music', title: 'Clear 5 charts from the MAGiCAL version folder with S or higher', progress: 5, goal: 5, rewardMiles: 400, cleared: true, period: 'Ends Sun 23:59' },
    { id: 'm-3', category: 'Music', title: 'Earn Full Combo or higher on any 3 Expert/Master charts', progress: 2, goal: 3, rewardMiles: 350, cleared: false, period: 'Ends Sun 23:59' },
    { id: 'm-4', category: 'Buddy', title: 'Play 2 tracks with a Friend or Circle member (Full Sync bonus)', progress: 2, goal: 2, rewardMiles: 600, cleared: true, period: 'Ends Sun 23:59' },
    { id: 'm-5', category: 'Login', title: 'Check weekly NET portal login bonus', progress: 1, goal: 1, rewardMiles: 150, cleared: true, period: 'Ends Sun 23:59' },
  ],
  maps: [
    {
      id: 'map-1',
      idx: '101',
      detailPath: '/maimai-mobile/map/eventMapDetail/?idx=101',
      name: 'MAGiCAL Starlight Chihou',
      type: 'Event',
      currentKm: 412,
      totalKm: 500,
      completed: false,
      endsAt: '2027/01/14',
      rewardSummary: 'Unlocks 魔法仕掛けのファンタジア + MAGiCAL Frame & Tour Member',
      milestones: [
        { id: 'ms-1', distanceKm: 50, rewardName: 'MAGiCAL Starlight Icon', rewardType: 'Icon', unlocked: true },
        { id: 'ms-2', distanceKm: 120, rewardName: 'Unfollow (Task Song Unlock)', rewardType: 'Song', unlocked: true },
        { id: 'ms-3', distanceKm: 250, rewardName: 'Salt (MAGiCAL Tour Member)', rewardType: 'Tour Member', unlocked: true },
        { id: 'ms-4', distanceKm: 350, rewardName: 'Starlight Prism Frame', rewardType: 'Frame', unlocked: true },
        { id: 'ms-5', distanceKm: 450, rewardName: 'MAGiCAL Starlight Nameplate', rewardType: 'Nameplate', unlocked: false },
        { id: 'ms-6', distanceKm: 500, rewardName: '魔法仕掛けのファンタジア (Perfect Challenge Song)', rewardType: 'Song', unlocked: false },
      ],
    },
    {
      id: 'map-2',
      idx: '102',
      detailPath: '/maimai-mobile/map/eventMapDetail/?idx=102',
      name: 'KALEIDXSCOPE Resonance Gate',
      type: 'Event',
      currentKm: 300,
      totalKm: 300,
      completed: true,
      endsAt: '2026/12/31',
      rewardSummary: 'Unlocked Xaleid◆scopiX & Rainbow Prism Title',
      milestones: [
        { id: 'ms-21', distanceKm: 50, rewardName: 'Resonance Key Icon', rewardType: 'Icon', unlocked: true },
        { id: 'ms-22', distanceKm: 150, rewardName: 'KALEIDXSCOPE Gate Frame', rewardType: 'Frame', unlocked: true },
        { id: 'ms-23', distanceKm: 250, rewardName: 'Xaleid◆scopiX (Boss Song Unlock)', rewardType: 'Song', unlocked: true },
        { id: 'ms-24', distanceKm: 300, rewardName: 'Rainbow Resonance Voyager', rewardType: 'Title', unlocked: true },
      ],
    },
    {
      id: 'map-3',
      idx: '201',
      detailPath: '/maimai-mobile/map/mapDetail/?idx=201',
      name: 'CiRCLE PLUS Arcade Street',
      type: 'Chiho',
      currentKm: 780,
      totalKm: 1000,
      completed: false,
      rewardSummary: 'Tour Members Lv.100 Awakening + 2,500 maiMile Milestone',
      milestones: [
        { id: 'ms-31', distanceKm: 150, rewardName: 'Arcade Street Chibi Icon', rewardType: 'Icon', unlocked: true },
        { id: 'ms-32', distanceKm: 400, rewardName: 'OV3RCLOCK (Area Unlock Song)', rewardType: 'Song', unlocked: true },
        { id: 'ms-33', distanceKm: 700, rewardName: 'CiRCLE PLUS Neon Frame', rewardType: 'Frame', unlocked: true },
        { id: 'ms-34', distanceKm: 1000, rewardName: 'CiRCLE PLUS Master Nameplate', rewardType: 'Nameplate', unlocked: false },
      ],
    },
    {
      id: 'map-4',
      idx: '202',
      detailPath: '/maimai-mobile/map/mapDetail/?idx=202',
      name: 'Sky Prism Chihou 4',
      type: 'Chiho',
      currentKm: 650,
      totalKm: 650,
      completed: true,
      rewardSummary: 'Completed — All songs & partners unlocked',
      milestones: [
        { id: 'ms-41', distanceKm: 100, rewardName: 'Sky Prism Tour Member', rewardType: 'Tour Member', unlocked: true },
        { id: 'ms-42', distanceKm: 350, rewardName: 'Sky Prism Horizon Frame', rewardType: 'Frame', unlocked: true },
        { id: 'ms-43', distanceKm: 650, rewardName: 'Sky Prism Complete Title', rewardType: 'Title', unlocked: true },
      ],
    },
    {
      id: 'map-5',
      idx: '203',
      detailPath: '/maimai-mobile/map/eventMapDetail/?idx=203',
      name: 'Heavenly Chihou 7 (Unstarted)',
      type: 'Event',
      currentKm: 0,
      totalKm: 774,
      completed: false,
      endsAt: '2027/02/28',
      rewardSummary: 'Not started yet (0 km) — 9 distance milestones up to 774 km',
      milestones: [
        { id: 'ms-50', distanceKm: 0, rewardName: 'First-Play Entry Bonus', rewardType: 'Item', unlocked: false },
        { id: 'ms-51', distanceKm: 158, rewardName: 'Tour Member #1', rewardType: 'Tour Member', unlocked: false },
        { id: 'ms-52', distanceKm: 300, rewardName: 'Task Track Unlock', rewardType: 'Song', unlocked: false },
        { id: 'ms-53', distanceKm: 588, rewardName: 'Event Nameplate', rewardType: 'Nameplate', unlocked: false },
        { id: 'ms-54', distanceKm: 774, rewardName: 'Boss Song & Complete Frame', rewardType: 'Frame', unlocked: false },
      ],
    },
  ],
  stampCards: [
    { id: 'st-1', title: 'MAGiCAL Partner Stamp Card', rewardType: 'Partner', stamps: 8, maxStamps: 10, active: true, completed: false },
    { id: 'st-2', title: 'Winter Aurora Nameplate Card', rewardType: 'Nameplate', stamps: 4, maxStamps: 10, active: false, completed: false },
    { id: 'st-3', title: 'CiRCLE Anniversary Frame Card', rewardType: 'Frame', stamps: 10, maxStamps: 10, active: false, completed: true },
    { id: 'st-4', title: 'Salt Chibi Icon Card', rewardType: 'Icon', stamps: 10, maxStamps: 10, active: false, completed: true },
  ],
  rankingTitle: 'MAGiCAL Season • International DX Rating Ranking',
  rankings: [
    { rank: 1, playerName: 'YOSHIKI☆', score: '16,584 RT', title: 'KING of Performai Champion' },
    { rank: 2, playerName: 'HARU_DX', score: '16,540 RT', title: 'ALL PERFECT+ Legend' },
    { rank: 3, playerName: 'KAZE★DX', score: '16,260 RT', title: 'maimai ALL PERFECT MASTER' },
    { rank: 142, playerName: 'SKY☆RUNNER', score: '16,014 RT', title: 'MAGiCAL RAINBOW VOYAGER', isYou: true },
    { rank: 143, playerName: 'SORA.WAVE', score: '16,002 RT', title: 'PANDORA BOX OPENER' },
  ],
};

export const DEMO_SHOP: ShopData = {
  source: 'demo',
  upstreamRoute: '/maimai-mobile/shop/',
  maiMiles: 14850,
  items: [
    { id: 'sh-1', category: 'Ticket', name: 'Area Distance 5× Boost Ticket', description: 'Multiplies Chiho/Event Map travel distance by 5× for one credit.', costMiles: 1500, stockLabel: '3 / 5 left this month', canExchange: true, rarity: 'Gold' },
    { id: 'sh-2', category: 'Ticket', name: 'Area Distance 3× Boost Ticket', description: 'Multiplies Chiho/Event Map travel distance by 3× for one credit.', costMiles: 800, stockLabel: 'Unlimited', canExchange: true, rarity: 'Silver' },
    { id: 'sh-3', category: 'Ticket', name: 'Freedom Mode 10-Min Ticket', description: 'Practice any song freely for 10 minutes with instant restart.', costMiles: 2000, stockLabel: '2 / 3 left this month', canExchange: true, rarity: 'Gold' },
    { id: 'sh-4', category: 'Tour Member', name: 'Otohime (MAGiCAL Dress)', description: 'Limited shop Tour Member with custom area bonus.', costMiles: 6000, stockLabel: '1 left', canExchange: true, rarity: 'Rainbow' },
    { id: 'sh-5', category: 'Nameplate', name: 'Starlight Prism Ribbon', description: 'Animated pastel spectrum nameplate for your player header.', costMiles: 3500, stockLabel: '1 left', canExchange: true, rarity: 'Rainbow' },
    { id: 'sh-6', category: 'Frame', name: 'CiRCLE Neon Stage', description: 'Glowing concentric ring arcade stage frame.', costMiles: 2800, stockLabel: '1 left', canExchange: true, rarity: 'Gold' },
    { id: 'sh-7', category: 'Present', name: 'Partner Favorite Cake ×3', description: 'Gift to raise Partner intimacy rank.', costMiles: 1200, stockLabel: 'Unlimited', canExchange: true, rarity: 'Silver' },
    { id: 'sh-8', category: 'Title', name: 'maiMile Millionaire', description: 'Commemorative Gold title from the maiMile exchange shop.', costMiles: 5000, stockLabel: 'Owned', owned: true, canExchange: false, rarity: 'Gold' },
  ],
};

export const DEMO_CIRCLE: CircleData = {
  source: 'demo',
  upstreamRoutes: [
    '/maimai-mobile/circle/',
    '/maimai-mobile/circle/festa/',
    '/maimai-mobile/circle/ranking/',
    '/maimai-mobile/circle/member/',
  ],
  joined: true,
  circleName: 'PRiSM★SLiDERS',
  circleId: 'CIR-8049-2026',
  circleClass: 'CLASS SS',
  greeting: 'International score pushers & B50 grinders — welcome to our Circle!',
  totalPoints: 148920,
  currentRank: 18,
  memberCount: 16,
  maxMembers: 20,
  challengeTitle: 'MAGiCAL Season Circle Challenge • Reach 160,000 Cumulative Points',
  challengeProgress: 148920,
  challengeGoal: 160000,
  members: [
    { id: 'cm-1', name: 'KAZE★DX', role: 'Leader', rating: 16260, points: 24180, lastActive: 'Today 13:18' },
    { id: 'cm-2', name: 'SKY☆RUNNER', role: 'Sub-Leader', rating: 16014, points: 21450, lastActive: 'Today 14:42', isYou: true },
    { id: 'cm-3', name: 'SORA.WAVE', role: 'Sub-Leader', rating: 16082, points: 19320, lastActive: 'Today 11:40' },
    { id: 'cm-4', name: 'MIRA♪CiRCLE', role: 'Member', rating: 15832, points: 16900, lastActive: 'Today 11:05' },
    { id: 'cm-5', name: 'REN_TAPSLIDE', role: 'Member', rating: 15394, points: 14210, lastActive: 'Yesterday' },
    { id: 'cm-6', name: 'YUKI_MIKU39', role: 'Member', rating: 14210, points: 11840, lastActive: '2 days ago' },
  ],
  rewards: [
    { id: 'cr-1', milestonePoints: 50000, rewardName: '1,000 maiMile Bonus', rewardType: 'maiMile', claimed: true },
    { id: 'cr-2', milestonePoints: 100000, rewardName: 'Circle Star Icon (Gold)', rewardType: 'Icon', claimed: true },
    { id: 'cr-3', milestonePoints: 140000, rewardName: 'PRiSM★SLiDERS Banner Frame', rewardType: 'Frame', claimed: true },
    { id: 'cr-4', milestonePoints: 160000, rewardName: 'CLASS SS Rainbow Circle Title', rewardType: 'Title', claimed: false },
    { id: 'cr-5', milestonePoints: 200000, rewardName: '5× Area Boost Ticket ×3', rewardType: 'Ticket', claimed: false },
  ],
  rankings: [
    { rank: 1, circleName: 'PANDORA∞BOX', circleClass: 'CLASS SSS', totalPoints: 289400, memberCount: 20 },
    { rank: 2, circleName: 'TAP_SLIDE_ALL_PERFECT', circleClass: 'CLASS SSS', totalPoints: 274110, memberCount: 20 },
    { rank: 3, circleName: 'SEA☆MAIMAI_UNION', circleClass: 'CLASS SSS', totalPoints: 251890, memberCount: 19 },
    { rank: 18, circleName: 'PRiSM★SLiDERS', circleClass: 'CLASS SS', totalPoints: 148920, memberCount: 16, isYourCircle: true },
    { rank: 19, circleName: 'VOCALOID_GROOVE', circleClass: 'CLASS SS', totalPoints: 146300, memberCount: 18 },
  ],
  festa: {
    active: true,
    theme: 'Which chart pattern do you love mastering more?',
    period: '2026/12/01 – 2026/12/15',
    yourPoints: 3420,
    teams: [
      { id: 'team-a', name: 'Team Delayed Slides', sharePct: 53.4, points: 1842900, color: '#0ea5e9', voted: true },
      { id: 'team-b', name: 'Team High-BPM Trills', sharePct: 46.6, points: 1608400, color: '#ec4899', voted: false },
    ],
    history: [
      { id: 'fh-1', theme: 'Favorite Arcade Time: Afternoon vs Late Night', period: '2026/11', winningTeam: 'Late Night Grinders', yourTeam: 'Late Night Grinders', yourPoints: 4180 },
      { id: 'fh-2', theme: 'DX Charts vs Classic Standard Charts', period: '2026/10', winningTeam: 'DX Charts', yourTeam: 'DX Charts', yourPoints: 3890 },
    ],
  },
};

export const DEMO_OPTIONS: GameOptionsData = {
  source: 'demo',
  upstreamRoute: '/maimai-mobile/home/userOption/updateUserOption/',
  formAction: '/maimai-mobile/home/userOption/updateUserOption/update/',
  playerName: 'SKY☆RUNNER',
  friendRegistSkip: '0',
  favoriteSongs: [
    { id: 'fav-1', title: 'Xaleid◆scopiX', artist: 'xi', genre: 'maimai' },
    { id: 'fav-2', title: 'PANDORA PARADOXXX', artist: '削除', genre: 'maimai' },
    { id: 'fav-3', title: 'Latent Kingdom', artist: 'Laur', genre: 'maimai' },
    { id: 'fav-4', title: 'World Vanquisher', artist: 'void (Mournfinale)', genre: 'ONGEKI & CHUNITHM' },
    { id: 'fav-5', title: 'メズマライザー', artist: 'サツキ', genre: 'niconico & VOCALOID' },
  ],
  options: [
    {
      key: 'optionKind',
      category: 'Preset',
      label: 'Option Preset Mode',
      value: '3',
      options: [
        { value: '0', label: 'Simple (Beginner)' },
        { value: '1', label: 'Simple (Intermediate)' },
        { value: '2', label: 'Simple (Advanced)' },
        { value: '3', label: 'Custom (Detailed)' },
      ],
      description: 'Switch between SEGA presets or full custom cabinet settings.',
    },
    {
      key: 'noteSpeed',
      category: 'Speed',
      label: 'Note Speed (Tap/Hold/Slide)',
      value: '7.5',
      options: ['5.0', '5.5', '6.0', '6.5', '7.0', '7.5', '8.0', '8.5', '9.0', 'SONIC'].map((v) => ({ value: v, label: v })),
      description: 'Approach speed of ring notes on the cabinet screen.',
    },
    {
      key: 'touchSpeed',
      category: 'Speed',
      label: 'Touch Note Speed',
      value: '7.0',
      options: ['5.0', '5.5', '6.0', '6.5', '7.0', '7.5', '8.0', '8.5', '9.0'].map((v) => ({ value: v, label: v })),
      description: 'Closing animation speed for center touch notes.',
    },
    {
      key: 'slideSpeed',
      category: 'Speed',
      label: 'Slide Display Timing',
      value: '-0.2',
      options: ['-1.0', '-0.6', '-0.4', '-0.2', '0.0', '+0.2', '+0.4', '+0.6', '+1.0'].map((v) => ({ value: v, label: v })),
      description: 'Adjusts how early or late slide stars begin moving.',
    },
    {
      key: 'adjustTiming',
      category: 'Game',
      label: 'Judgement Timing A (Audio Offset)',
      value: '0.0',
      options: ['-1.0', '-0.5', '-0.2', '0.0', '+0.2', '+0.5', '+1.0'].map((v) => ({ value: v, label: v })),
      description: 'Shifts audio judgement window for Fast/Late balance.',
    },
    {
      key: 'trackSkip',
      category: 'Game',
      label: 'Track Skip Condition',
      value: 'sss_plus',
      options: [
        { value: 'off', label: 'OFF' },
        { value: 'push', label: 'Hold 4 Buttons' },
        { value: 's_rank', label: 'Auto Skip if S Impossible' },
        { value: 'ss_rank', label: 'Auto Skip if SS Impossible' },
        { value: 'sss_rank', label: 'Auto Skip if SSS Impossible' },
        { value: 'sss_plus', label: 'Auto Skip if SSS+ Impossible' },
      ],
      description: 'Automatically skips the track when your target rank is no longer reachable.',
    },
    {
      key: 'dispCenter',
      category: 'Display',
      label: 'Center Screen Display',
      value: 'ach_minus',
      options: [
        { value: 'off', label: 'OFF' },
        { value: 'combo', label: 'Combo' },
        { value: 'ach_plus', label: 'Achievement (+)' },
        { value: 'ach_minus', label: 'Achievement (- from 101%)' },
        { value: 'dx_minus', label: 'DX Score (- from Max)' },
      ],
      description: 'Information displayed at the center of the ring during play.',
    },
    {
      key: 'dispJudge',
      category: 'Display',
      label: 'FAST / LATE & Judgement Display',
      value: 'type_3',
      options: [
        { value: 'off', label: 'Standard' },
        { value: 'type_1', label: 'Type 1 (Great & Below)' },
        { value: 'type_2', label: 'Type 2 (Normal Perfect & Below)' },
        { value: 'type_3', label: 'Type 3 (All Non-Critical)' },
      ],
      description: 'Shows early/late indicators around judged notes.',
    },
    {
      key: 'tapDesign',
      category: 'Design',
      label: 'Tap Note Design',
      value: '0',
      options: [
        { value: '0', label: 'Default' },
        { value: '1', label: 'Simple' },
        { value: '2', label: 'Bear' },
        { value: '3', label: 'Classic' },
      ],
      description: 'Visual ring design for tap notes.',
    },
    {
      key: 'ansVolume',
      category: 'Sound',
      label: 'Answer Sound Volume',
      value: '7',
      options: ['0', '3', '5', '7', '10'].map((v) => ({ value: v, label: `Level ${v}` })),
      description: 'Volume of the crisp rhythm guide click sound.',
    },
  ],
};

export function buildDemoAlbum(): AlbumData {
  const sampleRecords = buildDemoRecords().slice(0, 6);
  const demoLocations = [
    'ROUND1 Shibuya',
    'GiGO Akihabara Building 3',
    'Timezone Mall Taman Anggrek',
    'Cow Play Cow Moo Suntec City',
    'ROUND1 Ikebukuro',
    'Amazone Central Park',
  ];
  return {
    source: 'demo',
    upstreamRoute: '/maimai-mobile/playerData/photo/',
    note: 'Demo preview of cabinet-uploaded Memorial Photos. Connect your SEGA ID or Session Cookie to view and download your live /maimai-mobile/playerData/photo/ album.',
    photos: sampleRecords.map((rec, idx) => {
      const dateStr =
        rec.playedAt ||
        `2026/12/0${6 - Math.min(idx, 5)} 18:${String(10 + idx * 7).padStart(2, '0')}`;
      const safeTitle = rec.title.replace(/[<>:"/\\|?*]/g, '-').slice(0, 60);
      const diffLabel = rec.difficulty === 'Re:MASTER' ? 'ReMASTER' : rec.difficulty.toUpperCase();
      const datePart = dateStr.replace(/\//g, '-').replace(/\s+/, '_').replace(/:/g, '-');
      const jacket = rec.jacketUrl || '/derakuma.png';
      const imageUrl = jacket.startsWith('https://')
        ? `/api/asset?url=${encodeURIComponent(jacket)}`
        : jacket;
      return {
        id: `demo-photo-${idx + 1}`,
        title: rec.title,
        difficulty: rec.difficulty,
        chartType: rec.chartType,
        playedAt: dateStr,
        trackLabel: `TRACK 0${(idx % 4) + 1}`,
        location: demoLocations[idx % demoLocations.length],
        imageUrl,
        filename: `${datePart} ${safeTitle} ${diffLabel}.jpg`,
      };
    }),
  };
}

