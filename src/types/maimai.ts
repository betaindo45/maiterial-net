export type Difficulty = 'Basic' | 'Advanced' | 'Expert' | 'Master' | 'Re:MASTER';

export type DifficultyIndex = 0 | 1 | 2 | 3 | 4;

export type ChartType = 'DX' | 'STD' | 'UTAGE';

export type ClearRank =
  | 'SSS+'
  | 'SSS'
  | 'SS+'
  | 'SS'
  | 'S+'
  | 'S'
  | 'AAA'
  | 'AA'
  | 'A'
  | 'BBB'
  | 'BB'
  | 'B'
  | 'C'
  | 'D'
  | 'None';

export type FcStatus = '' | 'FC' | 'FC+' | 'AP' | 'AP+';

export type FsStatus = '' | 'SYNC' | 'FS' | 'FS+' | 'FDX' | 'FDX+';

export type TitleRarity = 'Normal' | 'Bronze' | 'Silver' | 'Gold' | 'Rainbow';

export interface ChartNoteCounts {
  tap: number;
  hold: number;
  slide: number;
  touch: number | null;
  break: number;
  total: number;
}

export interface ChartRegions {
  jp: boolean;
  intl: boolean;
  usa: boolean;
  cn: boolean;
}

export interface CatalogSheetSummary {
  type: ChartType;
  difficulty: Difficulty;
  level: string;
  levelValue: number;
  internalLevel?: number;
  noteDesigner?: string;
  noteCounts?: ChartNoteCounts;
  regions?: ChartRegions;
  version?: string;
}

export interface SongCatalogMetadata {
  artist?: string;
  bpm?: number | null;
  version?: string;
  releaseDate?: string | null;
  isLocked?: boolean;
  comment?: string | null;
  jacketUrl?: string;
  jacketFullUrl?: string;
  noteDesigner?: string;
  noteCounts?: ChartNoteCounts;
  regions?: ChartRegions;
  otherCharts?: CatalogSheetSummary[];
  zetarakuUrl?: string;
}

export interface PlayerProfile {
  name: string;
  rating: number;
  maxRating: number;
  title: string;
  titleRarity: TitleRarity;
  courseRank: string;
  classRank: string;
  starCount: number;
  playCount: number;
  currentVersionPlays: number;
  friendCode: string;
  iconUrl?: string;
  partnerName?: string;
  lastPlayedAt?: string;
  source: 'live' | 'demo';
  clearSummary: {
    sssPlus: number;
    sss: number;
    ssPlus: number;
    ss: number;
    sPlus: number;
    s: number;
    apPlus: number;
    ap: number;
    fcPlus: number;
    fc: number;
    fdxPlus: number;
    fdx: number;
    fsPlus: number;
    fs: number;
    totalCharts?: number;
    chartTotals?: Record<'All' | Difficulty, number>;
  };
}

export interface SongScore extends SongCatalogMetadata {
  id: string;
  title: string;
  genre: string;
  difficulty: Difficulty;
  diffIndex: DifficultyIndex;
  chartType: ChartType;
  chartTypeInferred?: boolean;
  utageType?: string;
  level: string;
  levelValue: number;
  achievement: number;
  rank: ClearRank;
  fc: FcStatus;
  fs: FsStatus;
  dxScore: number;
  dxScoreMax: number;
  dxStars: number;
  rating: number;
  isNew?: boolean;
  isCandidate?: boolean;
  isUnplayed?: boolean;
  idx?: string;
}

export interface SongDetailDifficultyScore {
  achievement: number;
  dxScore?: number;
  dxScoreMax?: number;
  fc?: FcStatus;
  fs?: FsStatus;
  dxStars?: number;
  level?: string;
}

export interface SongDetailInfo {
  source: 'live' | 'demo';
  idx: string;
  title?: string;
  chartType?: ChartType;
  playCountsByDifficulty: Partial<Record<Difficulty, number>>;
  lastPlayedByDifficulty?: Partial<Record<Difficulty, string>>;
  scoresByDifficulty?: Partial<Record<Difficulty, SongDetailDifficultyScore>>;
  totalPlayCount: number;
  lastPlayedAt?: string;
  isFavorite: boolean;
  canToggleFavorite: boolean;
  favoriteAction?: string;
  favoriteFields?: Record<string, string>;
}

export interface NoteJudgementRow {
  type: 'Tap' | 'Hold' | 'Slide' | 'Touch' | 'Break';
  critical: number;
  perfect: number;
  great: number;
  good: number;
  miss: number;
}

export interface PlayRecord extends SongCatalogMetadata {
  id: string;
  idx?: string;
  trackNumber: number;
  playedAt: string;
  title: string;
  difficulty: Difficulty;
  diffIndex: DifficultyIndex;
  chartType: ChartType;
  chartTypeInferred?: boolean;
  utageType?: string;
  level: string;
  levelValue: number;
  achievement: number;
  isNewRecord: boolean;
  rank: ClearRank;
  fc: FcStatus;
  fs: FsStatus;
  dxScore: number;
  dxScoreMax: number;
  dxStars: number;
  rating: number;
  ratingDelta?: number;
  maxCombo?: string;
  maxSync?: string;
  fastCount?: number;
  lateCount?: number;
  notesDesigner?: string;
  matchedPlayers?: string[];
  judgements?: NoteJudgementRow[];
}

export interface RatingBreakdown {
  totalRating: number;
  newTotal: number;
  oldTotal: number;
  newAvg: number;
  oldAvg: number;
  newFloor: number;
  oldFloor: number;
  newSongs: SongScore[];
  oldSongs: SongScore[];
  newCandidates?: SongScore[];
  oldCandidates?: SongScore[];
  newVersionLabel?: string;
  source: 'live' | 'demo';
}

export interface FriendItem {
  id: string;
  name: string;
  rating: number;
  title: string;
  titleRarity: TitleRarity;
  courseRank: string;
  classRank: string;
  isFavorite: boolean;
  lastLogin: string;
  comment?: string;
  iconUrl?: string;
  vsWins?: number;
  vsLosses?: number;
  idx?: string;
}

export interface RivalComparisonEntry {
  id: string;
  title: string;
  genre: string;
  difficulty: Difficulty;
  chartType: ChartType;
  level: string;
  levelValue: number;
  myAchievement: number | null;
  rivalAchievement: number | null;
  diff: number | null;
  outcome: 'win' | 'lose' | 'draw' | 'only-me' | 'only-rival';
  jacketUrl?: string;
}

export interface FriendVsResponse {
  source: 'live' | 'demo';
  friendIdx: string;
  difficulty: Difficulty;
  diffIndex: DifficultyIndex;
  entries: RivalComparisonEntry[];
}

export interface CollectionItem {
  id: string;
  category: 'Title' | 'Icon' | 'Nameplate' | 'Frame' | 'Partner' | 'Tour Member';
  name: string;
  description: string;
  rarity: TitleRarity;
  equipped?: boolean;
  unlocked: boolean;
  imageUrl?: string;
  level?: number;
  awakening?: number;
  areaGroup?: 'Area' | 'Event Area';
  idx?: string;
  token?: string;
  formAction?: string;
}

export interface TourMemberPreset {
  id: string;
  presetNumber: number;
  label: string;
  active: boolean;
  members: CollectionItem[];
  idx?: string;
  token?: string;
  formAction?: string;
}

export interface TourMemberFormationData {
  currentFormation: CollectionItem[];
  presets: TourMemberPreset[];
}

export interface CollectionsResponse {
  source: 'live' | 'demo';
  collections: CollectionItem[];
  tourMembers?: TourMemberFormationData;
}

// --- Events, Maps, Weekly Missions, Stamp Cards & Rankings ---
export interface MissionItem {
  id: string;
  category: 'Login' | 'Music' | 'Buddy';
  title: string;
  progress: number;
  goal: number;
  rewardMiles: number;
  cleared: boolean;
  period: string;
}

export interface EventMapMilestone {
  id: string;
  distanceKm: number;
  rewardName: string;
  rewardType: 'Song' | 'Tour Member' | 'Partner' | 'Icon' | 'Nameplate' | 'Frame' | 'Title' | 'Item';
  unlocked: boolean;
  remainingToUnlockKm?: number;
  imageUrl?: string;
}

export interface EventMapItem {
  id: string;
  idx?: string;
  detailIdx?: string;
  detailPath?: string;
  name: string;
  type: 'Event' | 'Chiho';
  currentKm: number;
  totalKm: number;
  completed: boolean;
  endsAt?: string;
  rewardSummary: string;
  bannerUrl?: string;
  milestones?: EventMapMilestone[];
}

export interface EventMapDetail {
  id: string;
  name: string;
  type: 'Event' | 'Chiho';
  releaseVersion?: string;
  period?: string;
  currentKm: number;
  totalKm: number;
  remainingKm: number;
  completed: boolean;
  hasCompleteBadge?: boolean;
  hasLockedMilestones?: boolean;
  bannerUrl?: string;
  description?: string;
  upstreamUrl: string;
  wikiUrl?: string;
  wikiEnriched?: boolean;
  milestones: EventMapMilestone[];
  source: 'live' | 'demo';
}

export interface AlbumPhotoItem {
  id: string;
  title: string;
  difficulty: Difficulty | 'Utage';
  chartType?: ChartType;
  utageType?: string;
  playedAt: string;
  trackLabel?: string;
  location?: string;
  imageUrl: string;
  filename: string;
}

export interface AlbumData {
  source: 'live' | 'demo';
  upstreamRoute: string;
  note?: string;
  photos: AlbumPhotoItem[];
}

export interface ChihoWikiVersion {
  version: string;
  url: string;
}

export interface ChihoWikiEntry {
  name: string;
  normalizedName: string;
  version?: string;
  period?: string;
  totalKm: number;
  wikiUrl: string;
  milestones: Array<{
    distanceKm: number;
    rewardType: EventMapMilestone['rewardType'];
    rewardName: string;
    rawType: string;
  }>;
}

export interface ChihoWikiSearchResponse {
  versions: ChihoWikiVersion[];
  selectedVersion: string;
  results: ChihoWikiEntry[];
}

export interface StampCardItem {
  id: string;
  title: string;
  rewardType: 'Partner' | 'Icon' | 'Nameplate' | 'Frame';
  stamps: number;
  maxStamps: number;
  active: boolean;
  completed: boolean;
  imageUrl?: string;
}

export interface RankingEntry {
  rank: number;
  playerName: string;
  score: string;
  title?: string;
  isYou?: boolean;
}

export interface EventsData {
  source: 'live' | 'demo';
  upstreamRoutes: string[];
  maiMiles: number;
  missionSummary?: string;
  missions: MissionItem[];
  maps: EventMapItem[];
  stampCards: StampCardItem[];
  rankingTitle: string;
  rankings: RankingEntry[];
}

// --- maiMile Shop ---
export interface ShopItem {
  id: string;
  category: 'Ticket' | 'Tour Member' | 'Partner' | 'Icon' | 'Nameplate' | 'Frame' | 'Title' | 'Present';
  name: string;
  description: string;
  costMiles: number;
  stockLabel?: string;
  owned?: boolean;
  canExchange?: boolean;
  rarity: TitleRarity;
  imageUrl?: string;
  formAction?: string;
  formFields?: Record<string, string>;
}

export interface ShopData {
  source: 'live' | 'demo';
  upstreamRoute: string;
  maiMiles: number;
  items: ShopItem[];
}

// --- Circle & CiRCLE FESTA ---
export interface CircleMember {
  id: string;
  name: string;
  role: 'Leader' | 'Sub-Leader' | 'Member';
  rating: number;
  points: number;
  lastActive: string;
  iconUrl?: string;
  isYou?: boolean;
}

export interface CircleReward {
  id: string;
  milestonePoints: number;
  rewardName: string;
  rewardType: string;
  claimed: boolean;
}

export interface CircleRankingRow {
  rank: number;
  circleName: string;
  circleClass: string;
  totalPoints: number;
  memberCount?: number;
  isYourCircle?: boolean;
}

export interface FestaTeam {
  id: string;
  name: string;
  sharePct: number;
  points: number;
  color: string;
  voted?: boolean;
}

export interface FestaRankingRow {
  rank: number;
  section?: 'top' | 'around_you';
  name: string;
  teamLabel?: string;
  updatedAt?: string;
  points: string;
  isYou?: boolean;
}

export interface FestaHistoryItem {
  id: string;
  theme: string;
  period: string;
  winningTeam: string;
  yourTeam: string;
  yourPoints: number;
  thumbnailUrl?: string;
}

export interface CircleData {
  source: 'live' | 'demo';
  upstreamRoutes: string[];
  joined: boolean;
  circleName: string;
  circleId: string;
  circleClass: string;
  greeting: string;
  tags?: string[];
  resetInfo?: string;
  totalPoints: number;
  currentRank: number;
  memberCount: number;
  maxMembers: number;
  challengeTitle: string;
  challengeProgress: number;
  challengeGoal: number;
  nextRewardText?: string;
  members: CircleMember[];
  rewards: CircleReward[];
  rankings: CircleRankingRow[];
  festa: {
    active: boolean;
    theme: string;
    themeImageUrl?: string;
    period: string;
    yourTeamName?: string;
    yourCircleName?: string;
    yourPoints: number;
    circleFestaPoints?: number;
    toNextRewardText?: string;
    teams: FestaTeam[];
    topRankings?: FestaRankingRow[];
    history: FestaHistoryItem[];
  };
}

// --- Game Options, Player Name, Favorite Songs & Live Route Inspector ---
export interface GameOptionItem {
  key: string;
  category: 'Preset' | 'Speed' | 'Game' | 'Display' | 'Design' | 'Sound';
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  description?: string;
}

export interface FavoriteSongItem {
  id: string;
  title: string;
  artist?: string;
  genre: string;
  jacketUrl?: string;
  bpm?: number | null;
  version?: string;
  orderId?: string;
  musicId?: string;
  token?: string;
  removeAction?: string;
}

export interface GameOptionsData {
  source: 'live' | 'demo';
  upstreamRoute: string;
  formAction?: string;
  hiddenFields?: Record<string, string>;
  options: GameOptionItem[];
  playerName?: string;
  playerNameToken?: string;
  friendRegistSkip?: string;
  friendRegistSkipToken?: string;
  favoriteSongs?: FavoriteSongItem[];
}

export interface MaimaiRouteInfo {
  path: string;
  title: string;
  group: string;
  upstreamUrl: string;
  description: string;
}

export interface LiveProxyPageResult {
  path: string;
  upstreamUrl: string;
  title: string;
  headings: string[];
  links: Array<{ text: string; path: string }>;
  textBlocks: string[];
  source: 'live' | 'demo';
}

export type ServerId = 'intl' | 'jp' | 'custom' | 'demo';

export type ServerHealthStatus = 'online' | 'maintenance' | 'tls_issue' | 'unreachable' | 'local';

export interface ServerConfigItem {
  id: ServerId;
  name: string;
  region: string;
  origin: string;
  siteId: string;
  description: string;
  health: ServerHealthStatus;
  latencyMs?: number;
  statusNote?: string;
  checkedAt?: string;
}

export interface ServerState {
  activeServerId: ServerId;
  autoSwitch: boolean;
  customOrigin: string;
  servers: ServerConfigItem[];
  lastSwitchReason?: string;
}

export interface AuthStatus {
  authenticated: boolean;
  mode: 'live' | 'demo';
  serverId: ServerId;
  serverOrigin: string;
  autoSwitch: boolean;
  playerName?: string;
  connectedAt?: string;
  aimeCards?: Array<{ idx: string; name: string }>;
  lastError?: string;
}

// --- Official News ---
export type NewsRegion = 'intl' | 'jp';

export type NewsSourceKind = 'facebook' | 'maintenance' | 'notice' | 'portal';

export interface NewsArticleItem {
  id: string;
  region: NewsRegion;
  title: string;
  publishedAt: string;
  dateLabel: string;
  category?: string;
  sourceKind?: NewsSourceKind;
  isMaintenance?: boolean;
  summary?: string;
  imageUrl?: string;
  images?: string[];
  paragraphs?: string[];
  articleUrl: string;
  pdfUrl?: string;
  sourceLabel: string;
}

export interface NewsFeedResponse {
  region: NewsRegion;
  fetchedAt: string;
  cached: boolean;
  sourceName: string;
  sourceUrl: string;
  socialUrl: string;
  socialLabel: string;
  facebookBridgeActive?: boolean;
  facebookFeedSource?: string;
  items: NewsArticleItem[];
}
